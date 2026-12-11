import { nowIso } from "../../db/util";
import { setSetting } from "../admin/settings";
import { ownerDefaultSkip, ownerDefaults } from "./defaults";
import { ensureStoryAi } from "./pipeline";
import { PIPELINE_PROMPT_VERSION } from "./prompts-local";
import type { RuntimeStatus } from "./runtime";
import { DEFAULT_ON_KEY, isPaused, localFor, OPT_OUT_KEY, PAUSE_KEY, resolveMode } from "./select";
import { logModeration } from "./store";
import type { AiDeps, LlmPriority } from "./types";

/** A story waiting for AI text. `reason` explains the queue position. */
export interface PendingStory {
  id: string;
  shortId: string;
  sourceCount: number;
  articleCount: number;
  breaking: boolean;
  lastPublishedAt: string;
  priority: LlmPriority;
}

interface Row {
  id: string;
  short_id: string;
  source_count: number;
  article_count: number;
  is_breaking: number;
  last_published_at: string;
}

/** `${articleCount}` last attempted per story in this process: a refused/extractive outcome is not retried until the story grows. */
const attempted = new Map<string, number>();
export function resetBacklogMemory(): void {
  attempted.clear();
}

/**
 * Next stories without an up-to-date AI result: breaking first, then multi-source stories of the last 48 h, then
 * newest. A story is "up to date" when an ok summary exists whose inputs cover the story (minus one late article).
 */
/**
 * A story is settled when a summary row of the current prompt version exists whose inputs cover the story (minus one
 * late article) and that is a final verdict: a real model result, a refusal (thin / conflict), a pre-gate verdict
 * (model "gate": sensitive, election, source policy) or a final gate/provider failure of the model. Extractive rows
 * written because the server was down or the budget ran out ("error" / "budget") are NOT settled: those retry.
 */
const SETTLED = `EXISTS (
  SELECT 1 FROM ai_outputs o
  WHERE o.subject_kind = 'story' AND o.subject_id = s.id AND o.kind = 'summary' AND o.prompt_version = @pv
    AND COALESCE(o.refusal_reason, '') <> 'superseded'
    AND COALESCE(json_array_length(o.input_article_ids), 0) >= s.article_count - 1
    AND (
      (o.status = 'ok' AND o.model <> 'extractive-v1')
      OR o.status = 'refused'
      OR o.model = 'gate'
      OR (o.status = 'extractive' AND o.refusal_reason IN ('gate', 'provider_invalid', 'provider_truncated', 'provider_refusal'))
    )
)`;

const PENDING_FROM = `FROM stories s
  WHERE s.state = 'visible' AND s.ai_blocked = 0 AND s.last_published_at >= @minPub AND NOT ${SETTLED}`;

/**
 * Next stories without a settled AI result: breaking first, then multi-source stories of the last 48 h, then newest.
 */
export function pendingStories(deps: AiDeps, opts: { limit: number; maxAgeDays: number }): PendingStory[] {
  const now = deps.clock.now();
  const rows = deps.db.sqlite
    .prepare(
      `SELECT s.id, s.short_id, s.source_count, s.article_count, s.is_breaking, s.last_published_at
       ${PENDING_FROM}
       ORDER BY s.is_breaking DESC,
                (s.source_count >= 2 AND s.last_published_at >= @recent) DESC,
                s.last_published_at DESC
       LIMIT @lim`,
    )
    .all({
      minPub: nowIso(now - opts.maxAgeDays * 86_400_000),
      recent: nowIso(now - 48 * 3_600_000),
      pv: PIPELINE_PROMPT_VERSION,
      lim: opts.limit + attempted.size,
    }) as Row[];
  const out: PendingStory[] = [];
  for (const r of rows) {
    if (attempted.get(r.id) === r.article_count) continue;
    out.push({
      id: r.id,
      shortId: r.short_id,
      sourceCount: r.source_count,
      articleCount: r.article_count,
      breaking: r.is_breaking === 1,
      lastPublishedAt: r.last_published_at,
      priority: r.is_breaking === 1 ? "high" : "low",
    });
    if (out.length >= opts.limit) break;
  }
  return out;
}

/** Stories waiting for AI text (SQL count; cheap enough for the admin poll). */
export function pendingCount(deps: AiDeps): number {
  const r = deps.db.sqlite.prepare(`SELECT COUNT(*) AS n ${PENDING_FROM}`).get({
    minPub: nowIso(deps.clock.now() - deps.config.ADA_LLM_BACKLOG_MAX_AGE_DAYS * 86_400_000),
    pv: PIPELINE_PROMPT_VERSION,
  }) as { n: number };
  return r.n;
}

/** Inference milliseconds spent by the local model in the last 60 minutes (durable: read from ai_outputs). */
export function busyMsLastHour(deps: AiDeps): number {
  const since = nowIso(deps.clock.now() - 3_600_000);
  const r = deps.db.sqlite
    .prepare(
      `SELECT COALESCE(SUM(latency_ms), 0) AS ms FROM ai_outputs
       WHERE kind = 'summary' AND created_at >= ? AND latency_ms IS NOT NULL AND model NOT IN ('extractive-v1', 'gate')`,
    )
    .get(since) as { ms: number };
  return r.ms;
}

export interface BacklogRun {
  processed: number;
  ok: number;
  extractive: number;
  stopped: "empty" | "paused" | "budget" | "deadline" | "aborted" | "disabled" | "breaker";
}

/**
 * Process the backlog until it is empty, the hourly inference budget is used, the deadline passes or the admin
 * pauses. One story at a time through the managed queue (concurrency is the provider's, not ours).
 */
export async function runBacklog(
  deps: AiDeps,
  opts: { maxMs: number; maxStories?: number; signal?: AbortSignal } = { maxMs: 240_000 },
): Promise<BacklogRun> {
  const run: BacklogRun = { processed: 0, ok: 0, extractive: 0, stopped: "empty" };
  const mode = resolveMode(deps);
  if ((mode !== "local" && mode !== "tiered") || !deps.config.ADA_LLM_BACKLOG) {
    run.stopped = "disabled";
    return run;
  }
  const t0 = Date.now();
  const budgetMs = deps.config.ADA_LLM_HOURLY_BUDGET_SEC * 1000;
  for (;;) {
    if (opts.signal?.aborted) return { ...run, stopped: "aborted" };
    if (isPaused(deps)) return { ...run, stopped: "paused" };
    if (Date.now() - t0 > opts.maxMs) return { ...run, stopped: "deadline" };
    if (opts.maxStories !== undefined && run.processed >= opts.maxStories)
      return { ...run, stopped: "deadline" };
    if (busyMsLastHour(deps) >= budgetMs) return { ...run, stopped: "budget" };
    if (localFor(deps).breakerState() === "open") return { ...run, stopped: "breaker" };
    const next = pendingStories(deps, { limit: 1, maxAgeDays: deps.config.ADA_LLM_BACKLOG_MAX_AGE_DAYS })[0];
    if (!next) return { ...run, stopped: "empty" };
    attempted.set(next.id, next.articleCount);
    try {
      const r = await ensureStoryAi(deps, next.id, {
        onDemand: true,
        priority: next.priority,
        retryErrors: true,
      });
      run.processed++;
      if (r.state === "ok" && r.provider !== "extractive") run.ok++;
      else {
        run.extractive++;
        // outage (not a verdict on the story): try again later instead of marking it done
        if (r.reason === "error") attempted.delete(next.id);
      }
    } catch (err) {
      deps.log.warn({ err: String(err), story: next.shortId }, "ai backlog item failed");
      attempted.delete(next.id);
      return { ...run, stopped: "breaker" };
    }
  }
}

// ------------------------------------------------------------------ admin status
export interface AiStatus {
  mode: string;
  paused: boolean;
  defaultOn: boolean;
  defaultOnEnv: boolean;
  optOut: string[];
  runtime: RuntimeStatus | null;
  health: { ok: boolean; hasModel: boolean; models: string[]; error?: string } | null;
  config: {
    baseUrl: string;
    api: string;
    model: string;
    fastModel: string | null;
    verify: string;
    concurrency: number;
    hourlyBudgetSec: number;
    backlog: boolean;
  };
  queue: { pending: number; busyMinutesLastHour: number; hourlyBudgetMinutes: number };
  last24h: {
    ok: number;
    extractive: number;
    refused: number;
    passRate: number | null;
    avgLatencyMs: number | null;
    byGate: Record<string, number>;
  };
  eligibleSources: {
    total: number;
    defaultOn: number;
    restricted: { id: string; name: string; reason: string }[];
  };
}

export async function aiStatus(deps: AiDeps, opts: { health?: boolean } = {}): Promise<AiStatus> {
  const c = deps.config;
  const mode = resolveMode(deps);
  const local = mode === "local" || mode === "tiered";
  const prov = local ? localFor(deps) : null;
  let health: AiStatus["health"] = null;
  if (prov && opts.health) {
    // transport-level probe through the same options the provider uses
    const { LocalProvider } = await import("./local");
    health = await new LocalProvider({
      baseUrl: c.ADA_LLM_BASE_URL,
      api: c.ADA_LLM_API,
      model: c.ADA_LLM_MODEL,
      apiKey: c.ADA_LLM_API_KEY,
      timeoutMs: 4000,
      retries: 0,
      temperature: 0,
      keepAlive: "1m",
      verify: "off",
    }).health();
  }
  const since = nowIso(deps.clock.now() - 86_400_000);
  const rows = deps.db.sqlite
    .prepare(
      `SELECT status, gates, latency_ms FROM ai_outputs
       WHERE subject_kind = 'story' AND kind = 'summary' AND created_at >= ? AND model NOT IN ('extractive-v1', 'gate')`,
    )
    .all(since) as { status: string; gates: string | null; latency_ms: number | null }[];
  const byGate: Record<string, number> = {};
  let ok = 0;
  let ex = 0;
  let refused = 0;
  const lat: number[] = [];
  for (const r of rows) {
    if (r.status === "ok") ok++;
    else if (r.status === "refused") refused++;
    else {
      ex++;
      for (const g of JSON.parse(r.gates ?? "[]") as string[]) byGate[g] = (byGate[g] ?? 0) + 1;
    }
    if (r.latency_ms) lat.push(r.latency_ms);
  }
  const d = ownerDefaults(deps);
  const srcs = deps.db.sqlite
    .prepare("SELECT id, name, status, config, reuse, ai_processing FROM sources")
    .all() as {
    id: string;
    name: string;
    status: string;
    config: string;
    reuse: string;
    ai_processing: string;
  }[];
  let defOn = 0;
  const restricted: { id: string; name: string; reason: string }[] = [];
  for (const s of srcs) {
    try {
      const cfg = JSON.parse(s.config) as { license: Parameters<typeof ownerDefaultSkip>[0]["license"] };
      // hot columns are the admin-editable truth (same rule as the pipeline)
      const license = { ...cfg.license, reuse: s.reuse, aiProcessing: s.ai_processing } as typeof cfg.license;
      const skip = ownerDefaultSkip({ license }, s, d);
      if (skip === null) defOn++;
      else if (skip !== "not-default-eligible" && skip !== "default-off")
        restricted.push({ id: s.id, name: s.name, reason: skip });
    } catch {
      /* unreadable config: counted as restricted by omission */
    }
  }
  return {
    mode,
    paused: isPaused(deps),
    defaultOn: d.on,
    defaultOnEnv: c.ADA_AI_DEFAULT_ON,
    optOut: [...d.optOut],
    runtime: prov ? prov.status() : null,
    health,
    config: {
      baseUrl: c.ADA_LLM_BASE_URL,
      api: c.ADA_LLM_API,
      model: c.ADA_LLM_MODEL,
      fastModel: c.ADA_LLM_MODEL_FAST ?? null,
      verify: c.ADA_LLM_VERIFY,
      concurrency: c.ADA_LLM_CONCURRENCY,
      hourlyBudgetSec: c.ADA_LLM_HOURLY_BUDGET_SEC,
      backlog: c.ADA_LLM_BACKLOG,
    },
    queue: {
      pending: local ? pendingCount(deps) : 0,
      busyMinutesLastHour: Math.round(busyMsLastHour(deps) / 600) / 100,
      hourlyBudgetMinutes: Math.round(c.ADA_LLM_HOURLY_BUDGET_SEC / 6) / 10,
    },
    last24h: {
      ok,
      extractive: ex,
      refused,
      passRate: ok + ex > 0 ? Math.round((ok / (ok + ex)) * 1000) / 1000 : null,
      avgLatencyMs: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null,
      byGate,
    },
    eligibleSources: { total: srcs.length, defaultOn: defOn, restricted },
  };
}

// ------------------------------------------------------------------ admin switches (all logged)
export function setPaused(deps: AiDeps, paused: boolean, actor: string): void {
  setSetting(deps, PAUSE_KEY, paused);
  logModeration(deps, {
    actor,
    action: paused ? "ai.pause" : "ai.resume",
    subjectKind: "setting",
    subjectId: PAUSE_KEY,
  });
}
export function setDefaultOn(deps: AiDeps, on: boolean, actor: string, reason?: string): void {
  setSetting(deps, DEFAULT_ON_KEY, on);
  logModeration(deps, {
    actor,
    action: on ? "ai.default_on" : "ai.default_off",
    subjectKind: "setting",
    subjectId: DEFAULT_ON_KEY,
    ...(reason ? { reason } : {}),
  });
}
export function setSourceOptOut(deps: AiDeps, sourceId: string, optOut: boolean, actor: string): string[] {
  const cur = new Set(ownerDefaults(deps).optOut);
  if (optOut) cur.add(sourceId);
  else cur.delete(sourceId);
  setSetting(deps, OPT_OUT_KEY, [...cur]);
  logModeration(deps, {
    actor,
    action: optOut ? "ai.source_opt_out" : "ai.source_opt_in",
    subjectKind: "source",
    subjectId: sourceId,
  });
  return [...cur];
}
