import { getSetting } from "../admin/settings";
import { AnthropicProvider } from "./anthropic";
import { ExtractiveProvider } from "./extractive";
import { LocalProvider } from "./local";
import { ManagedProvider, TieredProvider } from "./runtime";
import type { AiDeps, LlmProvider } from "./types";

export const PAUSE_KEY = "ai.paused";
export const DEFAULT_ON_KEY = "ai.defaultOn";
export const OPT_OUT_KEY = "ai.sourceOptOut";

const defaultExtractive = new ExtractiveProvider();
const anthropicCache = new Map<string, AnthropicProvider>();
const localCache = new Map<string, ManagedProvider>();

export type ResolvedMode = "local" | "anthropic" | "tiered" | "extractive";

/**
 * ADA_LLM_PROVIDER=auto: Claude for high-priority items when ANTHROPIC_API_KEY exists, the free local model for the
 * rest, extractive when the local server is down (the breaker makes that instant). Under NODE_ENV=test `auto` never
 * touches the network (anthropic when a key is injected, else extractive).
 */
export function resolveMode(deps: Pick<AiDeps, "config">): ResolvedMode {
  const c = deps.config;
  const key = !!c.ANTHROPIC_API_KEY;
  switch (c.ADA_LLM_PROVIDER) {
    case "extractive":
      return "extractive";
    case "anthropic":
      return key ? "anthropic" : "extractive";
    case "local":
      return "local";
    default:
      if (c.NODE_ENV === "test") return key ? "anthropic" : "extractive";
      return key ? "tiered" : "local";
  }
}

export function isPaused(deps: Pick<AiDeps, "db">): boolean {
  const v = getSetting<unknown>(deps, PAUSE_KEY, false);
  return v === true || v === 1 || v === "1" || v === "true";
}

function anthropicFor(deps: AiDeps): AnthropicProvider {
  const c = deps.config;
  const key = c.ANTHROPIC_API_KEY ?? "";
  const id = `${key.slice(-6)}|${c.ADA_AI_MODEL_FAST}|${c.ADA_AI_MODEL_SMART}`;
  let p = anthropicCache.get(id);
  if (!p) {
    p = new AnthropicProvider({
      apiKey: key,
      fastModel: c.ADA_AI_MODEL_FAST,
      smartModel: c.ADA_AI_MODEL_SMART,
    });
    anthropicCache.set(id, p);
  }
  return p;
}

/** The managed (queued, circuit-broken) local provider for this configuration; one per process and config. */
export function localFor(deps: AiDeps): ManagedProvider {
  const c = deps.config;
  const id = [
    c.ADA_LLM_BASE_URL,
    c.ADA_LLM_API,
    c.ADA_LLM_MODEL,
    c.ADA_LLM_MODEL_FAST ?? "",
    c.ADA_LLM_CONCURRENCY,
    c.ADA_LLM_VERIFY,
  ].join("|");
  let m = localCache.get(id);
  if (!m) {
    m = new ManagedProvider(
      new LocalProvider({
        baseUrl: c.ADA_LLM_BASE_URL,
        api: c.ADA_LLM_API,
        model: c.ADA_LLM_MODEL,
        fastModel: c.ADA_LLM_MODEL_FAST,
        apiKey: c.ADA_LLM_API_KEY,
        timeoutMs: c.ADA_LLM_TIMEOUT_MS,
        retries: c.ADA_LLM_RETRIES,
        temperature: c.ADA_LLM_TEMPERATURE,
        keepAlive: c.ADA_LLM_KEEP_ALIVE,
        // the claim pass in generateWithGates replaces the provider-side checker call (one call covers summary, key points and why)
        verify: "off",
      }),
      { concurrency: c.ADA_LLM_CONCURRENCY, smallModelQueueDepth: c.ADA_LLM_MODEL_FAST ? 40 : 0 },
    );
    localCache.set(id, m);
  }
  m.setPaused(() => isPaused(deps));
  return m;
}

/** Test hook: forget cached providers (breaker state, stats). */
export function resetProviders(): void {
  localCache.clear();
  anthropicCache.clear();
}

/** Injected provider, else the configured one (see resolveMode). */
export function providerFor(deps: AiDeps): LlmProvider {
  if (deps.provider) return deps.provider;
  switch (resolveMode(deps)) {
    case "extractive":
      return deps.extractive ?? defaultExtractive;
    case "anthropic":
      return anthropicFor(deps);
    case "local":
      return localFor(deps);
    case "tiered":
      return new TieredProvider(anthropicFor(deps), localFor(deps));
  }
}
export const extractiveFor = (deps: AiDeps): LlmProvider => deps.extractive ?? defaultExtractive;
export const isLlm = (p: LlmProvider): boolean => p.name !== "extractive";
