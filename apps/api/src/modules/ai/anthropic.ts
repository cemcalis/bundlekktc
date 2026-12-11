import Anthropic from "@anthropic-ai/sdk";
import { buildUserMessage, JSON_SCHEMAS, RESPONSE_VALIDATORS, SYSTEM_PROMPTS } from "./prompts";
import type { LlmProvider, LlmRequest, LlmResult, LlmTier, LlmUsage } from "./types";

/** USD per million tokens (cached 2026-11-26; claude-api skill). Unknown models are priced like Sonnet. */
const PRICES: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-sonnet-5-5": { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 },
};
const FALLBACK_PRICE = { in: 2, out: 10, cacheRead: 0.1, cacheWrite: 2.5 };

export function costOf(model: string, u: LlmUsage): number {
  const p = PRICES[model] ?? FALLBACK_PRICE;
  return (
    (u.tokensIn * p.in +
      u.tokensOut * p.out +
      u.cacheReadTokens * p.cacheRead +
      u.cacheWriteTokens * p.cacheWrite) /
    1_000_000
  );
}

/** Rough pre-flight estimate (budget guard): ~3 chars per token for Turkish input, output as given. */
export function estimateCost(model: string, inputChars: number, maxOutputTokens: number): number {
  return costOf(model, {
    tokensIn: Math.ceil(inputChars / 3),
    tokensOut: maxOutputTokens,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  });
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly kind: "refusal" | "truncated" | "invalid" | "api",
    readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface AnthropicProviderOptions {
  apiKey: string;
  fastModel: string;
  smartModel: string;
  timeoutMs?: number;
  maxRetries?: number;
  /** Inject a client (tests). */
  client?: Pick<Anthropic, "messages">;
}

const MAX_TOKENS: Record<string, number> = {
  story: 2000,
  article: 600,
  digest: 1500,
  ask: 700,
  translate: 500,
};

/**
 * Claude via @anthropic-ai/sdk 1.x. Structured output through `output_config.format` (JSON schema;
 * forced tool_choice is rejected on 5.5 models), fixed system prompt marked for prompt caching,
 * SDK retries (429/5xx/connection) and a request timeout.
 * Sampling parameters are NOT sent: Haiku 5.5 / Sonnet 5.5 reject non-default temperature
 * (docs/DEVIATIONS.md); determinism comes from schema + gates instead of T<=0.2.
 */
export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic";
  private client: Pick<Anthropic, "messages">;
  constructor(private opts: AnthropicProviderOptions) {
    this.client =
      opts.client ??
      new Anthropic({
        apiKey: opts.apiKey,
        timeout: opts.timeoutMs ?? 45_000,
        maxRetries: opts.maxRetries ?? 2,
      });
  }
  modelFor(tier: LlmTier): string {
    return tier === "smart" ? this.opts.smartModel : this.opts.fastModel;
  }
  async complete(req: LlmRequest): Promise<LlmResult> {
    const t0 = Date.now();
    const task = req.payload.task;
    const model = this.modelFor(req.tier);
    let res: Anthropic.Message;
    try {
      res = await this.client.messages.create({
        model,
        max_tokens: req.maxTokens ?? MAX_TOKENS[task] ?? 1000,
        system: [{ type: "text", text: SYSTEM_PROMPTS[task], cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: buildUserMessage(req.payload) }],
        output_config: { effort: "low", format: { type: "json_schema", schema: JSON_SCHEMAS[task] } },
      });
    } catch (err) {
      if (err instanceof Anthropic.APIError) throw new ProviderError(err.message, "api", err.status);
      throw new ProviderError(err instanceof Error ? err.message : String(err), "api");
    }
    if (res.stop_reason === "refusal") throw new ProviderError("model refused", "refusal");
    if (res.stop_reason === "max_tokens") throw new ProviderError("output truncated", "truncated");
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    let parsed: unknown;
    try {
      parsed = RESPONSE_VALIDATORS[task].parse(JSON.parse(text));
    } catch {
      throw new ProviderError("invalid structured output", "invalid");
    }
    const usage: LlmUsage = {
      tokensIn: res.usage.input_tokens,
      tokensOut: res.usage.output_tokens,
      cacheReadTokens: res.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: res.usage.cache_creation_input_tokens ?? 0,
    };
    return { data: parsed, usage, costUsd: costOf(model, usage), model, latencyMs: Date.now() - t0 };
  }
}
