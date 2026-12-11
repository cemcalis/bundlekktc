import { z } from "zod";
import { loadContestedTerms } from "../content/terms";
import { ProviderError } from "./anthropic";
import { pendingStories } from "./backlog";
import { ensureStoryAi, prepareStoryUnit } from "./pipeline";
import { pickPromptItems } from "./prompts-local";
import type { AiDeps, AiInputItem, LlmProvider, LlmRequest, LlmResult, LlmTier, StoryAi } from "./types";

/**
 * Remote worker protocol (apps/api/src/cli/ai-worker.ts): a worker on any machine pulls units, runs the local model
 * and the same gates (generateWithGates), and posts the generated JSON back. The server never trusts the worker:
 * `submitUnit` replays the output through the normal pipeline, so G5-G9 run again on the server and a bad output
 * ends as extractive text exactly as if the server had generated it.
 */
export interface WorkUnit {
  storyId: string;
  shortId: string;
  hash: string;
  originalTitle: string;
  leadShortId: string;
  sensitive: boolean;
  terms: string[];
  priority: "high" | "normal" | "low";
  items: AiInputItem[];
}

const LEASE_MS = 15 * 60_000;
const leases = new Map<string, number>();

export interface WorkBatch {
  units: WorkUnit[];
  /** stories settled without a model call (thin / sensitive / election / policy) */
  settledLocally: number;
  pending: number;
}

export async function takeWork(deps: AiDeps, limit: number): Promise<WorkBatch> {
  const now = Date.now();
  for (const [k, t] of leases) if (t < now) leases.delete(k);
  const cands = pendingStories(deps, {
    limit: limit * 3,
    maxAgeDays: deps.config.ADA_LLM_BACKLOG_MAX_AGE_DAYS,
  });
  const units: WorkUnit[] = [];
  let settled = 0;
  const terms = loadContestedTerms();
  for (const c of cands) {
    if (units.length >= limit) break;
    if (leases.has(c.id)) continue;
    const u = prepareStoryUnit(deps, c.id);
    if (!u) continue;
    if (u.pre) {
      // pre-LLM gate verdicts are written server-side; no model needed
      await ensureStoryAi(deps, c.id, { onDemand: true, priority: "low", retryErrors: true });
      settled++;
      continue;
    }
    leases.set(c.id, now + LEASE_MS);
    units.push({
      storyId: u.storyId,
      shortId: u.shortId,
      hash: u.hash,
      originalTitle: u.originalTitle,
      leadShortId: u.leadShortId,
      sensitive: u.sensitive,
      terms,
      priority: c.priority,
      items: pickPromptItems(u.kept).map((i) => ({
        articleId: i.articleId,
        shortId: i.shortId,
        sourceId: i.sourceId,
        sourceName: i.sourceName,
        title: i.title,
        excerpt: i.excerpt,
        publishedAt: i.publishedAt,
      })),
    });
  }
  return { units, settledLocally: settled, pending: cands.length };
}

export const SubmitSchema = z.object({
  storyId: z.string().min(1).max(80),
  hash: z.string().min(8).max(100),
  model: z.string().min(1).max(120),
  data: z.unknown(),
  usage: z.object({ tokensIn: z.number(), tokensOut: z.number() }).partial().optional(),
  latencyMs: z.number().int().nonnegative().max(3_600_000).optional(),
});
export type Submit = z.infer<typeof SubmitSchema>;

class ReplayProvider implements LlmProvider {
  readonly name = "local";
  readonly free = true;
  constructor(private b: Submit) {}
  modelFor(_t: LlmTier): string {
    return this.b.model;
  }
  cacheModels(): string[] {
    return [this.b.model];
  }
  async complete(req?: LlmRequest): Promise<LlmResult> {
    // the replay carries one finished output: targeted rewrites are not available (the worker already did them)
    const pl = req?.payload as { repair?: unknown; only?: unknown } | undefined;
    if (pl?.repair || pl?.only) throw new ProviderError("replay cannot repair", "invalid");
    return {
      data: this.b.data,
      usage: {
        tokensIn: this.b.usage?.tokensIn ?? 0,
        tokensOut: this.b.usage?.tokensOut ?? 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
      },
      costUsd: 0,
      model: this.b.model,
      latencyMs: this.b.latencyMs ?? 0,
    };
  }
}

export type SubmitOutcome = { status: "stale" } | { status: "recorded"; ai: StoryAi };

/** Validate + store a worker result. A changed story (hash differs) is rejected as stale so the worker moves on. */
export async function submitUnit(deps: AiDeps, b: Submit): Promise<SubmitOutcome> {
  const u = prepareStoryUnit(deps, b.storyId);
  leases.delete(b.storyId);
  if (!u || u.hash !== b.hash || u.pre) return { status: "stale" };
  const ai = await ensureStoryAi({ ...deps, provider: new ReplayProvider(b) }, b.storyId, {
    onDemand: true,
    priority: "low",
    retryErrors: true,
  });
  return { status: "recorded", ai };
}
