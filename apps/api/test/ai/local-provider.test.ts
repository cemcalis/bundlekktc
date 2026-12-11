import { describe, expect, it } from "vitest";
import { ProviderError } from "../../src/modules/ai/anthropic";
import {
  cleanProse,
  extractJson,
  LocalProvider,
  type LocalProviderOptions,
} from "../../src/modules/ai/local";
import type { AiInputItem, LlmRequest } from "../../src/modules/ai/types";

const item = (over: Partial<AiInputItem> = {}): AiInputItem => ({
  articleId: "a1",
  shortId: "a1b2c3d4",
  sourceId: "s1",
  sourceName: "Kıbrıs Postası",
  title: "Girne'de yol çalışması",
  excerpt: "Girne Belediyesi sahil yolunda asfalt çalışması yapılacağını duyurdu.",
  publishedAt: "2026-12-01T08:00:00Z",
  ...over,
});
const core = {
  headline: null,
  summary: "Girne Belediyesi'nin duyurusuna göre sahil yolunda asfalt çalışması yapılacak.",
  why: null,
  keyPoints: [{ text: "Sahil yolunda asfalt çalışması var", evidence: ["a1b2c3d4"] }],
  synthesis: null,
  tags: { category: "yasam", topics: ["belediye"], entities: ["Girne Belediyesi"] },
};
const req = (over: Record<string, unknown> = {}): LlmRequest => ({
  tier: "fast",
  payload: {
    task: "story",
    items: [item()],
    leadShortId: "a1b2c3d4",
    wantSynthesis: false,
    wantWhy: false,
    ...over,
  } as never,
});

type Call = { url: string; body: Record<string, unknown> };
function fakeOllama(
  handler: (body: Record<string, unknown>, n: number) => { status?: number; content?: unknown; raw?: string },
) {
  const calls: Call[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    calls.push({ url, body });
    if (url.endsWith("/api/tags"))
      return new Response(JSON.stringify({ models: [{ name: "qwen3:8b" }] }), { status: 200 });
    const r = handler(body, calls.length);
    const status = r.status ?? 200;
    if (status !== 200) return new Response(r.raw ?? "boom", { status });
    return new Response(
      JSON.stringify({
        message: { content: r.raw ?? JSON.stringify(r.content) },
        prompt_eval_count: 500,
        eval_count: 100,
        prompt_eval_duration: 2e9,
        eval_duration: 4e9,
        load_duration: 0,
        done_reason: "stop",
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}
const opts = (fetchFn: typeof fetch, over: Partial<LocalProviderOptions> = {}): LocalProviderOptions => ({
  baseUrl: "http://127.0.0.1:11434/",
  api: "ollama",
  model: "qwen3:8b",
  timeoutMs: 5000,
  retries: 0,
  temperature: 0.2,
  keepAlive: "5m",
  verify: "why",
  fetch: fetchFn,
  ...over,
});

describe("LocalProvider (Ollama native)", () => {
  it("sends schema, thinking off, low temperature and keep-alive; maps tokens and tok/s", async () => {
    const { calls, fetchFn } = fakeOllama(() => ({ content: core }));
    const p = new LocalProvider(opts(fetchFn));
    const r = await p.complete(req());
    expect(calls).toHaveLength(1);
    const b = calls[0]?.body as {
      think: boolean;
      format: { type: string };
      keep_alive: string;
      options: { temperature: number; num_predict: number };
    };
    expect(calls[0]?.url).toBe("http://127.0.0.1:11434/api/chat");
    expect(b.think).toBe(false);
    expect(b.format.type).toBe("object");
    expect(b.keep_alive).toBe("5m");
    expect(b.options.temperature).toBe(0.2);
    expect(r.costUsd).toBe(0);
    expect(r.usage).toMatchObject({ tokensIn: 500, tokensOut: 100 });
    expect(r.meta?.tokPerSec).toBe(25);
    expect((r.data as typeof core).summary).toContain("Girne Belediyesi");
    expect(p.free).toBe(true);
  });

  it("includes the three fictional few-shot turns before the real input", async () => {
    const { calls, fetchFn } = fakeOllama(() => ({ content: core }));
    await new LocalProvider(opts(fetchFn)).complete(req());
    const msgs = (calls[0]?.body.messages ?? []) as { role: string; content: string }[];
    expect(msgs.map((m) => m.role)).toEqual([
      "system",
      "user",
      "assistant",
      "user",
      "assistant",
      "user",
      "assistant",
      "user",
    ]);
    expect(msgs.at(-1)?.content).toContain("Kıbrıs Postası");
    expect(msgs[0]?.content).toContain("Girdide geçmeyen hiçbir sayı");
  });

  it("makes a synthesis call for multi-source material and a checker call for why", async () => {
    const { calls, fetchFn } = fakeOllama((body) => {
      const sys = String((body.messages as { content: string }[])[0]?.content);
      if (sys.includes("doğrulama editörü"))
        return { content: { checks: [{ field: "why", ok: false, unsupported: "dayanak yok" }] } };
      if (sys.includes("alan: synthesis"))
        return { content: { synthesis: "Kıbrıs Postası'na göre bir.\nİkinci satır." } };
      return { content: { ...core, why: "Haber sürücüleri ilgilendiriyor." } };
    });
    const r = await new LocalProvider(opts(fetchFn)).complete(req({ wantSynthesis: true, wantWhy: true }));
    expect(calls).toHaveLength(3);
    const d = r.data as { why: string | null; synthesis: string };
    expect(d.why).toBeNull(); // checker rejected it
    expect(d.synthesis).toBe("Kıbrıs Postası'na göre bir.\n\nİkinci satır.");
    expect(r.meta?.verify).toMatchObject({ ran: true, droppedWhy: true });
    expect(r.meta?.calls).toBe(3);
  });

  it("synthesis-only task makes exactly one call with the synthesis prompt and the retry note", async () => {
    const f = fakeOllama(() => ({ content: { synthesis: "Birinci paragraf.\n\nİkinci paragraf." } }));
    const r = await new LocalProvider(opts(f.fetchFn)).complete(
      req({ wantSynthesis: true, only: "synthesis", retryNote: "size:synthesis:90<150 words" }),
    );
    expect(f.calls).toHaveLength(1);
    expect(r.data).toEqual({ synthesis: "Birinci paragraf.\n\nİkinci paragraf." });
    const msgs = (f.calls[0]?.body.messages as { content: string }[]) ?? [];
    expect(msgs[1]?.content).toContain("90<150");
  });
  it("verify=off keeps why without a checker call; verify=all also checks the summary", async () => {
    const mk = (verify: "off" | "all") => {
      const f = fakeOllama((body) => {
        const sys = String((body.messages as { content: string }[])[0]?.content);
        if (sys.includes("doğrulama editörü"))
          return {
            content: {
              checks: [
                { field: "summary", ok: false, unsupported: "x" },
                { field: "why", ok: true, unsupported: null },
              ],
            },
          };
        return { content: { ...core, why: "Haber sürücüleri ilgilendiriyor." } };
      });
      return { f, p: new LocalProvider(opts(f.fetchFn, { verify })) };
    };
    const off = mk("off");
    const r1 = await off.p.complete(req({ wantWhy: true }));
    expect(off.f.calls).toHaveLength(1);
    expect((r1.data as { why: string }).why).toContain("sürücüleri");
    const all = mk("all");
    const r2 = await all.p.complete(req({ wantWhy: true }));
    expect(all.f.calls).toHaveLength(2);
    expect(r2.meta?.verify?.unsupported).toEqual([{ field: "summary", text: "x" }]);
  });

  it("an unusable checker drops why (never publish unverified)", async () => {
    const { fetchFn } = fakeOllama((body) => {
      const sys = String((body.messages as { content: string }[])[0]?.content);
      return sys.includes("doğrulama editörü")
        ? { raw: "not json at all" }
        : { content: { ...core, why: "Bir neden." } };
    });
    const r = await new LocalProvider(opts(fetchFn)).complete(req({ wantWhy: true }));
    expect((r.data as { why: unknown }).why).toBeNull();
    expect(r.meta?.verify).toMatchObject({ ran: false, droppedWhy: true });
  });

  it("repair task: one short call with the failing texts and their problems; no story, synthesis or checker", async () => {
    const f = fakeOllama(() => ({ content: { texts: [{ field: "summary", text: "Yeni cümle." }] } }));
    const p = new LocalProvider(opts(f.fetchFn));
    const r = await p.complete(
      req({
        repair: {
          texts: [{ field: "summary", text: "Eski cümle.", problems: ["kaynaktan 9 kelime kopyalandı"] }],
        },
      }),
    );
    expect(f.calls.filter((c) => c.url.endsWith("/api/chat"))).toHaveLength(1);
    expect(r.data).toEqual({ texts: [{ field: "summary", text: "Yeni cümle." }] });
    const msgs = (f.calls[0]?.body.messages as { role: string; content: string }[]) ?? [];
    expect(msgs).toHaveLength(2);
    expect(msgs[1]?.content).toContain("kopyalandı");
    expect(msgs[1]?.content).toContain("Eski cümle.");
  });
  it("repairs malformed JSON once (hotter, more tokens), then reports invalid", async () => {
    const good = fakeOllama((_b, n) => (n === 1 ? { raw: "```json\n{broken" } : { content: core }));
    const r = await new LocalProvider(opts(good.fetchFn)).complete(req());
    expect(good.calls).toHaveLength(2);
    expect(r.meta?.repaired).toEqual(["json"]);
    const bad = fakeOllama(() => ({ raw: "{nope" }));
    await expect(new LocalProvider(opts(bad.fetchFn)).complete(req())).rejects.toMatchObject({
      kind: "invalid",
    });
  });

  it("falls back when the server rejects `think` for a model, and remembers it", async () => {
    const { calls, fetchFn } = fakeOllama((body) =>
      body.think === false
        ? { status: 400, raw: '{"error":"gemma3 does not support thinking"}' }
        : { content: core },
    );
    const p = new LocalProvider(opts(fetchFn, { model: "gemma3:12b" }));
    await p.complete(req());
    expect(calls).toHaveLength(2);
    expect("think" in (calls[1]?.body ?? {})).toBe(false);
    await p.complete(req());
    expect("think" in (calls[2]?.body ?? {})).toBe(false);
  });

  it("retries 5xx with the configured retries, then raises an api error", async () => {
    const f = fakeOllama((_b, n) => (n < 3 ? { status: 503 } : { content: core }));
    const ok = await new LocalProvider(opts(f.fetchFn, { retries: 2 })).complete(req());
    expect(f.calls).toHaveLength(3);
    expect((ok.data as typeof core).summary).toBeTruthy();
    const dead = fakeOllama(() => ({ status: 500 }));
    await expect(new LocalProvider(opts(dead.fetchFn, { retries: 0 })).complete(req())).rejects.toMatchObject(
      { kind: "api", status: 500 },
    );
  });

  it("does not retry 4xx", async () => {
    const f = fakeOllama(() => ({ status: 404, raw: "model not found" }));
    await expect(new LocalProvider(opts(f.fetchFn, { retries: 3 })).complete(req())).rejects.toBeInstanceOf(
      ProviderError,
    );
    expect(f.calls).toHaveLength(1);
  });

  it("connection errors become api errors (so the breaker and extractive fallback engage)", async () => {
    const fetchFn = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(new LocalProvider(opts(fetchFn)).complete(req())).rejects.toMatchObject({ kind: "api" });
  });

  it("small request uses the fast model; cacheModels lists both", async () => {
    const { calls, fetchFn } = fakeOllama(() => ({ content: core }));
    const p = new LocalProvider(opts(fetchFn, { fastModel: "gemma3:4b" }));
    await p.complete({ ...req(), small: true });
    expect(calls[0]?.body.model).toBe("gemma3:4b");
    expect(p.cacheModels()).toEqual(["qwen3:8b", "gemma3:4b"]);
    expect(p.modelFor("fast")).toBe("qwen3:8b");
  });

  it("health lists models and checks the configured one", async () => {
    const { fetchFn } = fakeOllama(() => ({ content: core }));
    expect(await new LocalProvider(opts(fetchFn)).health()).toMatchObject({ ok: true, hasModel: true });
    expect(await new LocalProvider(opts(fetchFn, { model: "other:7b" })).health()).toMatchObject({
      ok: true,
      hasModel: false,
    });
  });

  it("other tasks (translate) use the shared prompts and schema", async () => {
    const { calls, fetchFn } = fakeOllama(() => ({ content: { headline: "Başlık", excerpt: "Özet" } }));
    const r = await new LocalProvider(opts(fetchFn)).complete({
      tier: "fast",
      payload: { task: "translate", headline: "Title", excerpt: "Text", sourceLang: "en", target: "tr" },
    });
    expect(r.data).toEqual({ headline: "Başlık", excerpt: "Özet" });
    expect(((calls[0]?.body.messages ?? []) as unknown[]).length).toBe(2);
  });
});

describe("LocalProvider (OpenAI-compatible)", () => {
  it("speaks /v1/chat/completions with json_schema, bearer key optional, and falls back to json_object", async () => {
    const calls: { url: string; body: Record<string, unknown>; auth?: string }[] = [];
    const fetchFn = (async (url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      calls.push({ url, body, auth: (init?.headers as Record<string, string>)?.authorization });
      if ((body.response_format as { type: string }).type === "json_schema")
        return new Response("unsupported response_format", { status: 400 });
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify(core) }, finish_reason: "stop" }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const p = new LocalProvider(
      opts(fetchFn, { api: "openai", baseUrl: "http://gpu.box:8080", apiKey: "free-tier" }),
    );
    const r = await p.complete(req());
    expect(calls[0]?.url).toBe("http://gpu.box:8080/v1/chat/completions");
    expect(calls[0]?.auth).toBe("Bearer free-tier");
    expect(calls).toHaveLength(2);
    expect(((calls[1]?.body.response_format ?? {}) as { type: string }).type).toBe("json_object");
    expect(r.usage.tokensOut).toBe(5);
    await p.complete(req()); // remembered: straight to json_object
    expect(calls).toHaveLength(3);
  });

  it("does not double /v1 when the base URL already has it", async () => {
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(core) } }] }), {
        status: 200,
      });
    }) as unknown as typeof fetch;
    await new LocalProvider(opts(fetchFn, { api: "openai", baseUrl: "http://x/v1" })).complete(req());
    expect(urls[0]).toBe("http://x/v1/chat/completions");
  });
});

describe("helpers", () => {
  it("extractJson strips think blocks and fences", () => {
    expect(extractJson('<think>hmm {x}</think>\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('blah {"a":2} trailing')).toEqual({ a: 2 });
    expect(() => extractJson("nothing")).toThrow();
  });
  it("cleanProse normalizes whitespace and paragraphs", () => {
    expect(cleanProse(" a  b \n c\n\n\n d ")).toBe("a b\n\nc\n\nd");
  });
});
