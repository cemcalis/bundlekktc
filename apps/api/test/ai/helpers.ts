import { loadConfig } from "../../src/config";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { fakeClock } from "../../src/lib/time";
import type { AiDeps, LlmProvider, LlmRequest, LlmResult, LlmTier } from "../../src/modules/ai/types";

export const NOW = Date.parse("2026-11-26T09:00:00Z");
export const GIRNE = "gjy92dot"; // 3 sources, 96-char excerpts
export const THIN = "8rmvm5gk"; // 1 source, 46-char excerpt
export const ELECTION = "8imlrqi2";
export const quiet = { info() {}, warn() {}, error() {} };

export type Handler = (req: LlmRequest, call: number) => unknown | Promise<unknown>;
export interface FakeProvider extends LlmProvider {
  calls: LlmRequest[];
}
export function fakeProvider(handler: Handler, name = "fake"): FakeProvider {
  const calls: LlmRequest[] = [];
  return {
    name,
    calls,
    modelFor: (t: LlmTier) => `fake-${t}`,
    async complete(req: LlmRequest): Promise<LlmResult> {
      calls.push(req);
      const data = await handler(req, calls.length);
      return {
        data,
        usage: { tokensIn: 100, tokensOut: 50, cacheReadTokens: 0, cacheWriteTokens: 0 },
        costUsd: 0.001,
        model: `fake-${req.tier}`,
        latencyMs: 1,
      };
    },
  };
}

export async function makeDeps(
  over: Partial<AiDeps> & { env?: Record<string, unknown> } = {},
): Promise<AiDeps> {
  const db = await createTestDb();
  seedDemo(db);
  const { env, ...rest } = over;
  return {
    db,
    config: { ...loadConfig(), NODE_ENV: "test" as const, ANTHROPIC_API_KEY: undefined, ...env },
    clock: fakeClock(NOW),
    log: quiet,
    isElectionMode: () => false,
    ...rest,
  } as AiDeps;
}

type StoryOut = {
  headline: string | null;
  summary: string;
  why: string | null;
  keyPoints: { text: string; evidence: string[] }[];
  synthesis: string | null;
};
/** A valid story output for the request's own items (evidence ids are article short ids). */
export function goodStory(req: LlmRequest, over: Partial<StoryOut> = {}): StoryOut {
  const items = (req.payload as { items?: { shortId: string }[] }).items ?? [];
  return {
    headline: null,
    summary: "Girne Belediyesi’ne göre sahil yolunda çalışma cuma günü sona erecek.",
    why: null,
    keyPoints: [
      {
        text: "Belediye çalışmanın cuma gününe kadar biteceğini bildirdi",
        evidence: [items[0]?.shortId ?? "x"],
      },
    ],
    synthesis: null,
    ...over,
  };
}
