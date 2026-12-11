import { ProviderError } from "./anthropic";
import { buildUserMessage, JSON_SCHEMAS, RESPONSE_VALIDATORS, SYSTEM_PROMPTS } from "./prompts";
import {
  coreUserMessage,
  entailUserMessage,
  FEW_SHOT_CORE,
  FEW_SHOT_ENTAIL,
  LOCAL_CORE_SCHEMA,
  LOCAL_CORE_Z,
  LOCAL_ENTAIL_SCHEMA,
  LOCAL_ENTAIL_Z,
  LOCAL_REPAIR_SCHEMA,
  LOCAL_REPAIR_Z,
  LOCAL_SYNTH_SCHEMA,
  LOCAL_SYNTH_Z,
  LOCAL_SYSTEM_CORE,
  LOCAL_SYSTEM_ENTAIL,
  LOCAL_SYSTEM_REPAIR,
  LOCAL_SYSTEM_SYNTH,
  LOCAL_SYSTEM_VERIFY,
  LOCAL_VERIFY_SCHEMA,
  LOCAL_VERIFY_Z,
  repairUserMessage,
  synthUserMessage,
  verifyUserMessage,
} from "./prompts-local";
import { fixAttributionSuffixes } from "./turkish";
import type {
  LlmMeta,
  LlmProvider,
  LlmRequest,
  LlmResult,
  LlmTier,
  LlmUsage,
  StoryGen,
  StoryGenPayload,
} from "./types";

export interface LocalProviderOptions {
  baseUrl: string;
  api: "ollama" | "openai";
  model: string;
  /** small fallback model (queue pressure / repeated failures) */
  fastModel?: string | undefined;
  apiKey?: string | undefined;
  timeoutMs: number;
  retries: number;
  temperature: number;
  keepAlive: string;
  verify: "off" | "why" | "all";
  /** Context window. Constant per model on purpose: Ollama reloads the model when it changes. */
  numCtx?: number;
  /** Inject fetch (tests / recorded fixtures). */
  fetch?: typeof fetch;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}
interface RawChat {
  content: string;
  tokensIn: number;
  tokensOut: number;
  promptMs: number;
  genMs: number;
  loadMs: number;
  truncated: boolean;
}

const MAX_TOKENS: Record<string, number> = {
  story: 750,
  article: 700,
  digest: 1500,
  ask: 700,
  translate: 500,
};
const SYNTH_MAX_TOKENS = 900;
const VERIFY_MAX_TOKENS = 600;

/** Strip reasoning blocks and code fences some servers leave around JSON. */
export function extractJson(text: string): unknown {
  let t = text.replace(/<think>[\s\S]*?<\/think>/giu, "").trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/iu.exec(t);
  if (fence?.[1]) t = fence[1].trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error("no json");
  }
}

/** Whitespace and paragraph hygiene for model prose (single newlines become paragraph breaks). */
export function cleanProse(s: string): string {
  return s
    .replace(/\r/gu, "")
    .split(/\n+/u)
    .map((l) => l.replace(/[ \t]+/gu, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}
const clean1 = (s: string): string => s.replace(/\s+/gu, " ").trim();

const foldLite = (s: string): string =>
  s
    .toLocaleLowerCase("tr")
    .replace(/[ç]/gu, "c")
    .replace(/[ğ]/gu, "g")
    .replace(/[ı]/gu, "i")
    .replace(/[ö]/gu, "o")
    .replace(/[ş]/gu, "s")
    .replace(/[ü]/gu, "u")
    .replace(/[^a-z0-9]+/gu, " ")
    .trim();

/**
 * Housekeeping on model prose before the gates: "[kaynak: X]" markers, a parenthesised outlet list ("(Yenidüzen,
 * Gündem Kıbrıs)") that small models append after the attribution, and a sentence cut off by a source's "..."
 * (the text is shortened to the last complete sentence). Never adds words.
 */
export function tidyModelText(text: string, outletNames: string[] = []): string {
  let t = clean1(text).replace(/\s*[[(]\s*(?:kaynak|source)s?\s*:[^\])]*[\])]/giu, "");
  const names = new Set(outletNames.map(foldLite).filter(Boolean));
  if (names.size > 0) {
    t = t.replace(/\s*\(([^()]{2,160})\)/gu, (m, inner: string) => {
      const parts = inner.split(/[,;]/u).map(foldLite).filter(Boolean);
      return parts.length > 0 && parts.every((x) => names.has(x)) ? "" : m;
    });
  }
  t = fixAttributionSuffixes(t, outletNames);
  const cut = t.search(/(?:…|\.{3})/u);
  if (cut >= 0) {
    const head = t.slice(0, cut);
    const lastEnd = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
    if (lastEnd > 20) t = head.slice(0, lastEnd + 1);
  }
  return clean1(t);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Local / OpenAI-compatible provider. Ollama native API by default (schema-constrained decoding, thinking
 * disabled, keep-alive); `api: "openai"` speaks /v1/chat/completions for LM Studio, llama.cpp, vLLM or a hosted
 * free tier. Needs no key. Stories are produced in a core call (headline, summary, key points, tags, why),
 * an optional synthesis call, and an optional checker pass for the "why it matters" text.
 */
export class LocalProvider implements LlmProvider {
  readonly name = "local";
  readonly free = true;
  private fetchFn: typeof fetch;
  private noThink = new Set<string>();
  private jsonObjectOnly = false;
  constructor(readonly opts: LocalProviderOptions) {
    this.fetchFn = opts.fetch ?? fetch;
  }
  modelFor(_tier: LlmTier): string {
    return this.opts.model;
  }
  cacheModels(): string[] {
    return [...new Set([this.opts.model, ...(this.opts.fastModel ? [this.opts.fastModel] : [])])];
  }
  private modelOf(req: LlmRequest): string {
    return req.small && this.opts.fastModel ? this.opts.fastModel : this.opts.model;
  }

  // ------------------------------------------------------------------ transport
  private url(path: string): string {
    const base = this.opts.baseUrl.replace(/\/+$/u, "");
    if (this.opts.api === "openai") return `${base.endsWith("/v1") ? base : `${base}/v1`}${path}`;
    return `${base}${path}`;
  }
  private headers(): Record<string, string> {
    return {
      "content-type": "application/json",
      ...(this.opts.apiKey ? { authorization: `Bearer ${this.opts.apiKey}` } : {}),
    };
  }

  /** GET model list; used by the health check (never throws). */
  async health(): Promise<{ ok: boolean; models: string[]; hasModel: boolean; error?: string }> {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 4000);
      const res = await this.fetchFn(this.url(this.opts.api === "openai" ? "/models" : "/api/tags"), {
        headers: this.headers(),
        signal: ctl.signal,
      });
      clearTimeout(t);
      if (!res.ok) return { ok: false, models: [], hasModel: false, error: `HTTP ${res.status}` };
      const j = (await res.json()) as { models?: { name: string }[]; data?: { id: string }[] };
      const models = (j.models ?? []).map((m) => m.name).concat((j.data ?? []).map((m) => m.id));
      const norm = (n: string) => n.replace(/:latest$/u, "");
      const hasModel = models.some((m) => norm(m) === norm(this.opts.model));
      return { ok: true, models, hasModel };
    } catch (err) {
      return {
        ok: false,
        models: [],
        hasModel: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  private async chat(
    model: string,
    messages: ChatMessage[],
    schema: Record<string, unknown>,
    maxTokens: number,
    opts: { temperature?: number } = {},
  ): Promise<RawChat> {
    const temperature = opts.temperature ?? this.opts.temperature;
    let lastErr: ProviderError | null = null;
    for (let attempt = 0; attempt <= this.opts.retries; attempt++) {
      if (attempt > 0) await sleep(1500 * attempt);
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), this.opts.timeoutMs);
      try {
        const raw =
          this.opts.api === "openai"
            ? await this.chatOpenAi(model, messages, schema, maxTokens, temperature, ctl.signal)
            : await this.chatOllama(model, messages, schema, maxTokens, temperature, ctl.signal);
        return raw;
      } catch (err) {
        if (err instanceof ProviderError) {
          lastErr = err;
          // 4xx other than 429 will not get better by retrying
          if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) throw err;
        } else {
          const aborted = err instanceof Error && err.name === "AbortError";
          lastErr = new ProviderError(
            aborted
              ? `local model timeout after ${this.opts.timeoutMs} ms`
              : String((err as Error)?.message ?? err),
            "api",
          );
        }
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastErr ?? new ProviderError("local model failed", "api");
  }

  private async chatOllama(
    model: string,
    messages: ChatMessage[],
    schema: Record<string, unknown>,
    maxTokens: number,
    temperature: number,
    signal: AbortSignal,
  ): Promise<RawChat> {
    const body: Record<string, unknown> = {
      model,
      messages,
      stream: false,
      format: schema,
      keep_alive: this.opts.keepAlive,
      options: {
        temperature,
        top_p: 0.9,
        repeat_penalty: 1.05,
        seed: 42,
        num_ctx: this.opts.numCtx ?? 6144,
        num_predict: maxTokens,
      },
    };
    if (!this.noThink.has(model)) body.think = false;
    let res = await this.fetchFn(this.url("/api/chat"), {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
      signal,
    });
    if (res.status === 400 && body.think === false) {
      const msg = await res.text();
      if (/think/iu.test(msg)) {
        this.noThink.add(model);
        delete body.think;
        res = await this.fetchFn(this.url("/api/chat"), {
          method: "POST",
          headers: this.headers(),
          body: JSON.stringify(body),
          signal,
        });
      } else throw new ProviderError(`ollama: ${msg.slice(0, 200)}`, "api", 400);
    }
    if (!res.ok)
      throw new ProviderError(
        `ollama HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`,
        "api",
        res.status,
      );
    const j = (await res.json()) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
      prompt_eval_duration?: number;
      eval_duration?: number;
      load_duration?: number;
      done_reason?: string;
    };
    return {
      content: j.message?.content ?? "",
      tokensIn: j.prompt_eval_count ?? 0,
      tokensOut: j.eval_count ?? 0,
      promptMs: (j.prompt_eval_duration ?? 0) / 1e6,
      genMs: (j.eval_duration ?? 0) / 1e6,
      loadMs: (j.load_duration ?? 0) / 1e6,
      truncated: j.done_reason === "length",
    };
  }

  private async chatOpenAi(
    model: string,
    messages: ChatMessage[],
    schema: Record<string, unknown>,
    maxTokens: number,
    temperature: number,
    signal: AbortSignal,
  ): Promise<RawChat> {
    const send = async (jsonObject: boolean) => {
      const msgs = jsonObject
        ? [
            {
              role: "system" as const,
              content: `${messages[0]?.content ?? ""}\nJSON şeması: ${JSON.stringify(schema)}`,
            },
            ...messages.slice(1),
          ]
        : messages;
      return this.fetchFn(this.url("/chat/completions"), {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({
          model,
          messages: msgs,
          temperature,
          max_tokens: maxTokens,
          seed: 42,
          response_format: jsonObject
            ? { type: "json_object" }
            : { type: "json_schema", json_schema: { name: "ada_output", strict: true, schema } },
        }),
        signal,
      });
    };
    const t0 = Date.now();
    let res = await send(this.jsonObjectOnly);
    if (res.status === 400 && !this.jsonObjectOnly) {
      this.jsonObjectOnly = true;
      res = await send(true);
    }
    if (!res.ok)
      throw new ProviderError(
        `openai-compat HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`,
        "api",
        res.status,
      );
    const j = (await res.json()) as {
      choices?: { message?: { content?: string }; finish_reason?: string }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const ms = Date.now() - t0;
    return {
      content: j.choices?.[0]?.message?.content ?? "",
      tokensIn: j.usage?.prompt_tokens ?? 0,
      tokensOut: j.usage?.completion_tokens ?? 0,
      promptMs: 0,
      genMs: ms,
      loadMs: 0,
      truncated: j.choices?.[0]?.finish_reason === "length",
    };
  }

  /** chat + JSON parse + schema validation, with one repair retry (hotter, longer) on malformed output. */
  private async json<T>(
    model: string,
    messages: ChatMessage[],
    schema: Record<string, unknown>,
    validator: { parse(v: unknown): T },
    maxTokens: number,
    acc: Acc,
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = await this.chat(
        model,
        messages,
        schema,
        attempt === 0 ? maxTokens : Math.round(maxTokens * 1.5),
        {
          temperature: attempt === 0 ? undefined : Math.min(0.5, this.opts.temperature + 0.2),
        },
      );
      acc.add(raw);
      try {
        return validator.parse(extractJson(raw.content));
      } catch {
        if (attempt === 1)
          throw new ProviderError(
            raw.truncated ? "output truncated" : "invalid structured output",
            raw.truncated ? "truncated" : "invalid",
          );
        acc.repairs.push("json");
      }
    }
    throw new ProviderError("invalid structured output", "invalid");
  }

  // ------------------------------------------------------------------ tasks
  async complete(req: LlmRequest): Promise<LlmResult> {
    const t0 = Date.now();
    const model = this.modelOf(req);
    const acc = new Acc();
    const task = req.payload.task;
    let data: unknown;
    let verify: LlmMeta["verify"];
    if (task === "story" && (req.payload as StoryGenPayload).entail) {
      const p = req.payload as StoryGenPayload;
      const claims = p.entail?.claims ?? [];
      data = await this.json(
        model,
        [
          { role: "system", content: LOCAL_SYSTEM_ENTAIL },
          ...FEW_SHOT_ENTAIL,
          { role: "user", content: entailUserMessage(p.items, claims) },
        ],
        LOCAL_ENTAIL_SCHEMA as unknown as Record<string, unknown>,
        LOCAL_ENTAIL_Z,
        Math.min(1100, 120 + claims.length * 110),
        acc,
      );
    } else if (task === "story" && (req.payload as StoryGenPayload).repair) {
      const p = req.payload as StoryGenPayload;
      const texts = p.repair?.texts ?? [];
      data = await this.json(
        model,
        [
          { role: "system", content: LOCAL_SYSTEM_REPAIR },
          { role: "user", content: repairUserMessage(p.items, texts) },
        ],
        LOCAL_REPAIR_SCHEMA as unknown as Record<string, unknown>,
        LOCAL_REPAIR_Z,
        Math.min(1400, 120 + texts.reduce((n, t) => n + Math.ceil(t.text.length / 2.2), 0) * 2),
        acc,
      );
    } else if (task === "story" && (req.payload as StoryGenPayload).only === "synthesis") {
      const p = req.payload as StoryGenPayload;
      const s = await this.json(
        model,
        [
          { role: "system", content: LOCAL_SYSTEM_SYNTH },
          { role: "user", content: synthUserMessage(p) },
        ],
        LOCAL_SYNTH_SCHEMA as unknown as Record<string, unknown>,
        LOCAL_SYNTH_Z,
        SYNTH_MAX_TOKENS,
        acc,
      );
      data = { synthesis: cleanProse(s.synthesis) };
    } else if (task === "story" || task === "article") {
      const out = await this.story(model, req, acc);
      data = out.data;
      verify = out.verify;
    } else {
      const sys = SYSTEM_PROMPTS[task];
      const msgs: ChatMessage[] = [
        { role: "system", content: sys },
        { role: "user", content: buildUserMessage(req.payload) },
      ];
      data = await this.json(
        model,
        msgs,
        JSON_SCHEMAS[task],
        RESPONSE_VALIDATORS[task],
        req.maxTokens ?? MAX_TOKENS[task] ?? 800,
        acc,
      );
    }
    return {
      data,
      usage: acc.usage(),
      costUsd: 0,
      model,
      latencyMs: Date.now() - t0,
      meta: acc.meta(verify),
    };
  }

  private async story(
    model: string,
    req: LlmRequest,
    acc: Acc,
  ): Promise<{ data: StoryGen; verify: LlmMeta["verify"] }> {
    const p = req.payload as
      | StoryGenPayload
      | { task: "article"; items: StoryGenPayload["items"]; retryNote?: string };
    const messages: ChatMessage[] = [
      { role: "system", content: LOCAL_SYSTEM_CORE },
      ...FEW_SHOT_CORE,
      { role: "user", content: coreUserMessage(p) },
    ];
    const core = await this.json(
      model,
      messages,
      LOCAL_CORE_SCHEMA as unknown as Record<string, unknown>,
      LOCAL_CORE_Z,
      req.maxTokens ?? MAX_TOKENS[p.task] ?? 900,
      acc,
    );
    const wantWhy = p.task === "story" && p.wantWhy;
    const outlets = p.items.map((i) => i.sourceName);
    const out: StoryGen = {
      headline: core.headline ? clean1(core.headline) : null,
      summary: tidyModelText(core.summary, outlets),
      why: wantWhy && core.why ? tidyModelText(core.why, outlets) : null,
      keyPoints: core.keyPoints.map((k) => ({
        text: tidyModelText(k.text, outlets),
        evidence: k.evidence.map((e) => e.trim()),
      })),
      synthesis: null,
      tags: core.tags
        ? {
            category: core.tags.category ?? null,
            topics: core.tags.topics ?? [],
            entities: (core.tags.entities ?? []).map(clean1),
          }
        : null,
    };
    if (p.task === "story" && p.wantSynthesis) {
      const sm: ChatMessage[] = [
        { role: "system", content: LOCAL_SYSTEM_SYNTH },
        { role: "user", content: synthUserMessage(p) },
      ];
      try {
        const s = await this.json(
          model,
          sm,
          LOCAL_SYNTH_SCHEMA as unknown as Record<string, unknown>,
          LOCAL_SYNTH_Z,
          SYNTH_MAX_TOKENS,
          acc,
        );
        out.synthesis = cleanProse(s.synthesis)
          .split("\n\n")
          .map((x) => tidyModelText(x, outlets))
          .filter(Boolean)
          .join("\n\n");
      } catch (err) {
        // synthesis is optional: keep the core result, the size gate does not require it when absent
        if (!(err instanceof ProviderError)) throw err;
        if (err.kind === "api") throw err;
        acc.repairs.push("synthesis-failed");
      }
    }
    const verify = await this.verifyPass(model, p.items, out, acc);
    if (verify?.droppedWhy) out.why = null;
    return { data: out, verify };
  }

  /** Second pass: a separate checker call that judges whether `why` (and optionally `summary`) is fully supported. */
  private async verifyPass(
    model: string,
    items: StoryGenPayload["items"],
    out: StoryGen,
    acc: Acc,
  ): Promise<LlmMeta["verify"]> {
    const mode = this.opts.verify;
    const fields: { field: string; text: string }[] = [];
    if (out.why && mode !== "off") fields.push({ field: "why", text: out.why });
    if (mode === "all") {
      fields.push({ field: "summary", text: out.summary });
      for (const [i, k] of out.keyPoints.entries()) fields.push({ field: `keyPoint${i}`, text: k.text });
      if (out.synthesis) fields.push({ field: "synthesis", text: out.synthesis.slice(0, 2500) });
    }
    if (fields.length === 0) return undefined;
    const msgs: ChatMessage[] = [
      { role: "system", content: LOCAL_SYSTEM_VERIFY },
      { role: "user", content: verifyUserMessage(items, fields) },
    ];
    try {
      const v = await this.json(
        model,
        msgs,
        LOCAL_VERIFY_SCHEMA as unknown as Record<string, unknown>,
        LOCAL_VERIFY_Z,
        VERIFY_MAX_TOKENS,
        acc,
      );
      const unsupported = v.checks
        .filter((c) => !c.ok)
        .map((c) => ({ field: c.field, text: c.unsupported ?? "" }));
      return { ran: true, unsupported, droppedWhy: unsupported.some((u) => u.field === "why") };
    } catch (err) {
      if (err instanceof ProviderError && err.kind === "api") throw err;
      // checker unusable: the unverified `why` must not be published
      return { ran: false, unsupported: [], droppedWhy: !!out.why };
    }
  }
}

class Acc {
  calls = 0;
  tokensIn = 0;
  tokensOut = 0;
  promptMs = 0;
  genMs = 0;
  loadMs = 0;
  repairs: string[] = [];
  add(r: RawChat): void {
    this.calls++;
    this.tokensIn += r.tokensIn;
    this.tokensOut += r.tokensOut;
    this.promptMs += r.promptMs;
    this.genMs += r.genMs;
    this.loadMs += r.loadMs;
  }
  usage(): LlmUsage {
    return { tokensIn: this.tokensIn, tokensOut: this.tokensOut, cacheReadTokens: 0, cacheWriteTokens: 0 };
  }
  meta(verify?: LlmMeta["verify"]): LlmMeta {
    return {
      calls: this.calls,
      tokPerSec: this.genMs > 0 ? Math.round((this.tokensOut / this.genMs) * 10_000) / 10 : null,
      promptMs: Math.round(this.promptMs),
      genMs: Math.round(this.genMs),
      loadMs: Math.round(this.loadMs),
      ...(verify ? { verify } : {}),
      ...(this.repairs.length ? { repaired: this.repairs } : {}),
    };
  }
}
