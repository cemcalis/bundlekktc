import { describe, expect, it } from "vitest";
import { ProviderError } from "../../src/modules/ai/anthropic";
import { ManagedProvider, TieredProvider } from "../../src/modules/ai/runtime";
import type { LlmPriority, LlmProvider, LlmRequest, LlmResult } from "../../src/modules/ai/types";

const result = (model = "m", latencyMs = 10): LlmResult => ({
  data: {},
  usage: { tokensIn: 1, tokensOut: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
  costUsd: 0,
  model,
  latencyMs,
  meta: { calls: 1, tokPerSec: 20, promptMs: 0, genMs: 1, loadMs: 0 },
});
const req = (priority?: LlmPriority, tag = ""): LlmRequest =>
  ({ tier: "fast", priority, payload: { task: "translate", headline: tag, excerpt: "" } }) as LlmRequest;

function gated() {
  const order: string[] = [];
  const waiting: { tag: string; release: (e?: Error) => void }[] = [];
  const inner: LlmProvider = {
    name: "local",
    free: true,
    modelFor: () => "m",
    cacheModels: () => ["m", "small"],
    complete: (r) =>
      new Promise((resolve, reject) => {
        const tag = (r.payload as { headline: string }).headline;
        order.push(tag);
        waiting.push({ tag, release: (e) => (e ? reject(e) : resolve(result())) });
      }),
  };
  return { inner, order, waiting };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("ManagedProvider queue", () => {
  it("runs high before normal before low, FIFO inside a class, one at a time", async () => {
    const g = gated();
    const m = new ManagedProvider(g.inner, { concurrency: 1 });
    const ps = [
      m.complete(req("low", "L1")),
      m.complete(req("low", "L2")),
      m.complete(req("normal", "N1")),
      m.complete(req("high", "H1")),
    ];
    await tick();
    expect(g.order).toEqual(["L1"]); // already running
    expect(m.status()).toMatchObject({ running: 1, queued: 3 });
    for (let i = 0; i < 4; i++) {
      g.waiting[i]?.release();
      await tick();
    }
    await Promise.all(ps);
    expect(g.order).toEqual(["L1", "H1", "N1", "L2"]);
  });

  it("honors concurrency 2", async () => {
    const g = gated();
    const m = new ManagedProvider(g.inner, { concurrency: 2 });
    void m.complete(req(undefined, "a"));
    void m.complete(req(undefined, "b"));
    void m.complete(req(undefined, "c"));
    await tick();
    expect(g.order).toEqual(["a", "b"]);
  });

  it("rejects when the queue is full and when paused", async () => {
    const g = gated();
    const m = new ManagedProvider(g.inner, { concurrency: 1, maxQueue: 1 });
    void m.complete(req(undefined, "a"));
    void m.complete(req(undefined, "b"));
    await expect(m.complete(req(undefined, "c"))).rejects.toThrow(/queue full/);
    let paused = true;
    const p = new ManagedProvider(g.inner, { concurrency: 1, isPaused: () => paused });
    await expect(p.complete(req())).rejects.toThrow(/paused/);
    paused = false;
    void p.complete(req(undefined, "d"));
    await tick();
    expect(g.order).toContain("d");
  });

  it("uses the small model for low-priority work when the queue is deep", async () => {
    const seen: (boolean | undefined)[] = [];
    const inner: LlmProvider = {
      name: "local",
      modelFor: () => "m",
      complete: async (r) => {
        seen.push(r.small);
        await tick();
        return result();
      },
    };
    const m = new ManagedProvider(inner, { concurrency: 1, smallModelQueueDepth: 1 });
    await Promise.all([
      m.complete(req("low")),
      m.complete(req("low")),
      m.complete(req("low")),
      m.complete(req("high")),
    ]);
    expect(seen[0]).toBeUndefined();
    expect(seen).toContain(true);
  });
});

describe("circuit breaker", () => {
  const down: LlmProvider = {
    name: "local",
    modelFor: () => "m",
    complete: async () => {
      throw new ProviderError("connect ECONNREFUSED", "api");
    },
  };
  it("opens after 3 infrastructure failures, fails fast, half-opens after the cool-down and closes on success", async () => {
    let now = 1_000_000;
    let healthy = false;
    const calls = { n: 0 };
    const inner: LlmProvider = {
      name: "local",
      modelFor: () => "m",
      complete: async () => {
        calls.n++;
        if (!healthy) throw new ProviderError("ECONNREFUSED", "api");
        return result();
      },
    };
    const m = new ManagedProvider(inner, { concurrency: 1, now: () => now, breakerBaseMs: 30_000 });
    for (let i = 0; i < 3; i++) await expect(m.complete(req())).rejects.toThrow();
    expect(m.breakerState()).toBe("open");
    expect(m.status().breakerUntil).toBeTruthy();
    const before = calls.n;
    await expect(m.complete(req())).rejects.toThrow(/circuit open/);
    expect(calls.n).toBe(before); // no network call while open
    now += 31_000;
    expect(m.breakerState()).toBe("half-open");
    healthy = true;
    await m.complete(req());
    expect(m.breakerState()).toBe("closed");
    expect(m.status().lastError).toMatch(/ECONNREFUSED/);
  });

  it("a failed half-open probe re-opens with a longer cool-down", async () => {
    let now = 0;
    const m = new ManagedProvider(down, { concurrency: 1, now: () => now, breakerBaseMs: 10_000 });
    for (let i = 0; i < 3; i++) await expect(m.complete(req())).rejects.toThrow();
    const first = Date.parse(m.status().breakerUntil ?? "");
    now += 11_000;
    await expect(m.complete(req())).rejects.toThrow();
    const second = Date.parse(m.status().breakerUntil ?? "");
    expect(first).toBe(10_000);
    expect(second - now).toBe(20_000);
    expect(m.breakerState()).toBe("open");
  });

  it("per-input errors (invalid JSON) do not trip the breaker", async () => {
    const inner: LlmProvider = {
      name: "local",
      modelFor: () => "m",
      complete: async () => {
        throw new ProviderError("invalid structured output", "invalid");
      },
    };
    const m = new ManagedProvider(inner, { concurrency: 1 });
    for (let i = 0; i < 6; i++) await expect(m.complete(req())).rejects.toThrow();
    expect(m.breakerState()).toBe("closed");
    expect(m.status().failures).toBe(6);
  });

  it("status reports latency, throughput and cache models", async () => {
    const inner: LlmProvider = {
      name: "local",
      modelFor: () => "m",
      cacheModels: () => ["m", "small"],
      complete: async () => result("m", 100),
    };
    const m = new ManagedProvider(inner, { concurrency: 1 });
    await m.complete(req());
    await m.complete(req());
    expect(m.status()).toMatchObject({
      provider: "local",
      model: "m",
      fastModel: "small",
      avgLatencyMs: 100,
      avgTokPerSec: 20,
      calls: 2,
      breaker: "closed",
    });
  });
});

describe("TieredProvider", () => {
  it("routes high priority to the paid side and the rest to the free side; cache sees both", async () => {
    const mk = (name: string, free: boolean): LlmProvider => ({
      name,
      free,
      modelFor: () => name,
      complete: async () => result(name),
    });
    const t = new TieredProvider(mk("claude", false), mk("local", true));
    expect((await t.complete(req("high"))).model).toBe("claude");
    expect((await t.complete(req("normal"))).model).toBe("local");
    expect((await t.complete(req())).model).toBe("local");
    expect(t.cacheModels().sort()).toEqual(["claude", "local"]);
    expect(t.isFreeFor(req("high"))).toBe(false);
    expect(t.isFreeFor(req("low"))).toBe(true);
  });
});
