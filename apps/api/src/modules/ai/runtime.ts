import { ProviderError } from "./anthropic";
import type { LlmPriority, LlmProvider, LlmRequest, LlmResult, LlmTier } from "./types";

const RANK: Record<LlmPriority, number> = { high: 0, normal: 1, low: 2 };

export interface RuntimeOptions {
  concurrency: number;
  /** Requests waiting beyond this are rejected (reader-facing calls fall back to extractive). */
  maxQueue?: number;
  /** consecutive infrastructure failures that open the breaker */
  breakerThreshold?: number;
  breakerBaseMs?: number;
  breakerMaxMs?: number;
  /** Switch to the small model when more than this many requests wait (0 = never). */
  smallModelQueueDepth?: number;
  isPaused?: () => boolean;
  now?: () => number;
}

export interface RuntimeStatus {
  provider: string;
  model: string;
  fastModel: string | null;
  breaker: "closed" | "open" | "half-open";
  breakerUntil: string | null;
  paused: boolean;
  queued: number;
  running: number;
  calls: number;
  failures: number;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  avgTokPerSec: number | null;
  lastError: string | null;
  lastErrorAt: string | null;
  lastOkAt: string | null;
}

interface Job {
  req: LlmRequest;
  rank: number;
  seq: number;
  resolve(r: LlmResult): void;
  reject(e: unknown): void;
}

/**
 * Wraps any provider with a priority queue (breaking/reader first), bounded concurrency, a circuit breaker
 * (a dead server is not hammered: calls fail instantly and the pipeline serves extractive text), rolling
 * latency / throughput statistics and a pause switch.
 */
export class ManagedProvider implements LlmProvider {
  readonly name: string;
  readonly free: boolean | undefined;
  private queue: Job[] = [];
  private running = 0;
  private seq = 0;
  private fails = 0;
  private openUntil = 0;
  private halfOpenProbe = false;
  private trips = 0;
  private lat: number[] = [];
  private tps: number[] = [];
  private calls = 0;
  private failures = 0;
  private lastError: string | null = null;
  private lastErrorAt = 0;
  private lastOkAt = 0;
  private now: () => number;
  constructor(
    private inner: LlmProvider,
    private o: RuntimeOptions,
  ) {
    this.name = inner.name;
    this.free = inner.free;
    this.now = o.now ?? Date.now;
  }
  modelFor(tier: LlmTier): string {
    return this.inner.modelFor(tier);
  }
  cacheModels(): string[] {
    return this.inner.cacheModels?.() ?? [this.inner.modelFor("fast")];
  }
  setPaused(fn: () => boolean): void {
    this.o.isPaused = fn;
  }
  get depth(): number {
    return this.queue.length;
  }

  breakerState(): "closed" | "open" | "half-open" {
    if (this.openUntil === 0) return "closed";
    return this.now() < this.openUntil ? "open" : "half-open";
  }

  complete(req: LlmRequest): Promise<LlmResult> {
    if (this.o.isPaused?.()) return Promise.reject(new ProviderError("AI paused by admin", "api"));
    const st = this.breakerState();
    if (st === "open")
      return Promise.reject(new ProviderError("circuit open (LLM server unreachable)", "api"));
    if (st === "half-open") {
      if (this.halfOpenProbe)
        return Promise.reject(new ProviderError("circuit half-open (probe running)", "api"));
      this.halfOpenProbe = true;
    }
    const max = this.o.maxQueue ?? 200;
    if (this.queue.length >= max) {
      if (st === "half-open") this.halfOpenProbe = false;
      return Promise.reject(new ProviderError("LLM queue full", "api"));
    }
    return new Promise<LlmResult>((resolve, reject) => {
      this.queue.push({ req, rank: RANK[req.priority ?? "normal"], seq: this.seq++, resolve, reject });
      this.queue.sort((a, b) => a.rank - b.rank || a.seq - b.seq);
      this.pump();
    });
  }

  private pump(): void {
    while (this.running < this.o.concurrency && this.queue.length > 0) {
      const job = this.queue.shift();
      if (!job) break;
      this.running++;
      const small =
        (this.o.smallModelQueueDepth ?? 0) > 0 && this.queue.length >= (this.o.smallModelQueueDepth ?? 0);
      const req = small && job.req.priority === "low" ? { ...job.req, small: true } : job.req;
      this.inner
        .complete(req)
        .then((r) => {
          this.onOk(r);
          job.resolve(r);
        })
        .catch((e) => {
          this.onFail(e);
          job.reject(e);
        })
        .finally(() => {
          this.running--;
          this.pump();
        });
    }
  }

  private onOk(r: LlmResult): void {
    this.fails = 0;
    this.openUntil = 0;
    this.halfOpenProbe = false;
    this.trips = 0;
    this.calls++;
    this.lastOkAt = this.now();
    this.lat.push(r.latencyMs);
    if (this.lat.length > 200) this.lat.shift();
    if (r.meta?.tokPerSec) {
      this.tps.push(r.meta.tokPerSec);
      if (this.tps.length > 200) this.tps.shift();
    }
  }

  private onFail(e: unknown): void {
    this.calls++;
    this.failures++;
    this.lastError = e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300);
    this.lastErrorAt = this.now();
    // only infrastructure failures trip the breaker; refusals/invalid JSON are per-input
    const infra = e instanceof ProviderError && e.kind === "api";
    if (!infra) {
      this.halfOpenProbe = false;
      return;
    }
    this.fails++;
    const threshold = this.o.breakerThreshold ?? 3;
    if (this.fails >= threshold || this.halfOpenProbe) {
      this.trips++;
      const base = this.o.breakerBaseMs ?? 30_000;
      const ms = Math.min(this.o.breakerMaxMs ?? 600_000, base * 2 ** Math.max(0, this.trips - 1));
      this.openUntil = this.now() + ms;
    }
    this.halfOpenProbe = false;
  }

  status(): RuntimeStatus {
    const sorted = [...this.lat].sort((a, b) => a - b);
    const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
    const iso = (t: number) => (t ? new Date(t).toISOString() : null);
    return {
      provider: this.name,
      model: this.inner.modelFor("fast"),
      fastModel: (this.inner.cacheModels?.() ?? []).find((m) => m !== this.inner.modelFor("fast")) ?? null,
      breaker: this.breakerState(),
      breakerUntil: this.openUntil > this.now() ? iso(this.openUntil) : null,
      paused: !!this.o.isPaused?.(),
      queued: this.queue.length,
      running: this.running,
      calls: this.calls,
      failures: this.failures,
      avgLatencyMs: avg(this.lat),
      p95LatencyMs: sorted.length
        ? (sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? null)
        : null,
      avgTokPerSec: (() => {
        const a = avg(this.tps.map((x) => x * 10));
        return a === null ? null : a / 10;
      })(),
      lastError: this.lastError,
      lastErrorAt: iso(this.lastErrorAt),
      lastOkAt: iso(this.lastOkAt),
    };
  }
}

/**
 * Auto mode with a key: Claude for `high` priority requests (breaking news, a reader waiting), the free local
 * model for everything else. Cached rows of either model are served.
 */
export class TieredProvider implements LlmProvider {
  readonly name: string;
  readonly free = false;
  constructor(
    private high: LlmProvider,
    private rest: LlmProvider,
  ) {
    this.name = rest.name;
  }
  modelFor(tier: LlmTier): string {
    return this.rest.modelFor(tier);
  }
  cacheModels(): string[] {
    return [
      ...new Set([
        ...(this.rest.cacheModels?.() ?? [this.rest.modelFor("fast")]),
        ...(this.high.cacheModels?.() ?? [this.high.modelFor("fast")]),
      ]),
    ];
  }
  complete(req: LlmRequest): Promise<LlmResult> {
    return (req.priority === "high" ? this.high : this.rest).complete(req);
  }
  /** Budget guard needs to know which side will run. */
  isFreeFor(req: LlmRequest): boolean {
    return req.priority === "high" ? !!this.high.free : !!this.rest.free;
  }
  tier(req: LlmRequest): LlmProvider {
    return req.priority === "high" ? this.high : this.rest;
  }
}
