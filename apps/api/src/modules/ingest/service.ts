import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { SourceConfig } from "@ada/shared";
import { and, desc, eq, inArray, isNull, lte, or } from "drizzle-orm";
import type { AdaDb } from "../../db";
import { nowIso } from "../../db/util";
import {
  HostLimiter,
  memoryStore,
  RobotsClient,
  type SafeFetchOptions,
  type SafeFetchResult,
  Scheduler,
} from "../../lib";
import { ingestRuns, sourceFeeds, sources } from "./db-tables";
import { assessHealth, type HealthReport } from "./health";
import { refreshSourcePolicy } from "./policy";
import {
  type FeedRecord,
  getSource,
  getSources,
  loadSourceFiles,
  type SourceOverrides,
  type SourceRecord,
  type SourceStatus,
  type SyncResult,
  setSourceOverrides,
  setSourceStatus,
  syncRegistry,
} from "./registry";
import { type IngestLogger, IngestRuntime, runFeed } from "./runner";
import type { FeedRunResult } from "./types";

export const DEFAULT_SOURCES_DIR = join(fileURLToPath(new URL("../../../data/sources", import.meta.url)));

export interface IngestServiceOptions {
  db: AdaDb;
  /** directory with the catalog files + user.json (default apps/api/data/sources) */
  sourcesDir?: string;
  /** inject a registry instead of reading files (tests) */
  sources?: SourceConfig[];
  fetcher?: (url: string, opts?: SafeFetchOptions) => Promise<SafeFetchResult>;
  fetchOptions?: Partial<SafeFetchOptions>;
  now?: () => number;
  random?: () => number;
  log?: IngestLogger;
  /** global bound on simultaneous feed fetches (default 12; per-host stays serialized at hostRatePerSec) */
  concurrency?: number;
  /** per-host requests/second (default 1) */
  hostRatePerSec?: number;
  /** scheduler tick (default 30 s) */
  tickMs?: number;
  /** run the first tick immediately (ADA_INGEST_ON_BOOT) */
  onBoot?: boolean;
  /** feeds started per tick (default 40) */
  maxPerTick?: number;
  /** push-realtime: called after a scheduler tick that stored new articles (the push module clusters + scans at once) */
  onNewItems?: (newItems: number) => void;
  ogPerRun?: number;
}

export interface IngestRequest {
  sourceId?: string;
  feedUrl?: string;
  /** ignore schedule and paused/blocked state (never taken-down / forbidden sources) */
  force?: boolean;
}

export interface IngestSummary {
  startedAt: string;
  finishedAt: string;
  feeds: FeedRunResult[];
  totals: {
    feeds: number;
    ok: number;
    errors: number;
    new: number;
    updated: number;
    seen: number;
    dropped: number;
  };
}

export function summarize(feeds: FeedRunResult[], startedAt: string): IngestSummary {
  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    feeds,
    totals: {
      feeds: feeds.length,
      ok: feeds.filter((f) => f.status === "ok" || f.status === "not_modified").length,
      errors: feeds.filter((f) => f.status === "error" || f.status === "blocked").length,
      new: feeds.reduce((a, f) => a + f.itemsNew, 0),
      updated: feeds.reduce((a, f) => a + f.itemsUpdated, 0),
      seen: feeds.reduce((a, f) => a + f.itemsSeen, 0),
      dropped: feeds.reduce((a, f) => a + f.itemsDropped, 0),
    },
  };
}

export class IngestService {
  readonly rt: IngestRuntime;
  readonly robots: RobotsClient;
  readonly limiter: HostLimiter;
  private scheduler: Scheduler | null = null;
  private inflight = new Set<string>();
  private hostChains = new Map<string, Promise<unknown>>();
  private abort = new AbortController();
  private activeRuns = new Set<Promise<unknown>>();

  constructor(private o: IngestServiceOptions) {
    this.limiter = new HostLimiter({ ratePerSec: o.hostRatePerSec ?? 1, burst: 2 });
    this.robots = new RobotsClient({
      ...(o.fetcher ? { fetcher: o.fetcher as never } : {}),
      ...(o.fetchOptions ? { fetchOptions: o.fetchOptions as SafeFetchOptions } : {}),
    });
    this.rt = new IngestRuntime({
      db: o.db,
      robots: this.robots,
      limiter: this.limiter,
      ...(o.fetcher ? { fetcher: o.fetcher } : {}),
      ...(o.fetchOptions ? { fetchOptions: o.fetchOptions } : {}),
      ...(o.now ? { now: o.now } : {}),
      ...(o.random ? { random: o.random } : {}),
      ...(o.log ? { log: o.log } : {}),
      ...(o.ogPerRun !== undefined ? { ogPerRun: o.ogPerRun } : {}),
      signal: this.abort.signal,
    });
  }

  /** Load the registry (files or injected list) into the DB. Idempotent; call on boot. */
  init(): { sync: SyncResult; errors: string[] } {
    if (this.o.sources) return { sync: syncRegistry(this.o.db, this.o.sources, this.rt.now()), errors: [] };
    const loaded = loadSourceFiles(this.o.sourcesDir ?? DEFAULT_SOURCES_DIR);
    return { sync: syncRegistry(this.o.db, loaded.sources, this.rt.now()), errors: loaded.errors };
  }

  getSources(opts: { enabledOnly?: boolean } = {}): SourceRecord[] {
    return getSources(this.o.db, opts);
  }
  getSource(id: string): SourceRecord | null {
    return getSource(this.o.db, id);
  }
  setOverrides(id: string, patch: SourceOverrides): SourceRecord {
    return setSourceOverrides(this.o.db, id, patch, this.rt.now());
  }
  setStatus(id: string, status: SourceStatus, reason: string | null = null): void {
    setSourceStatus(this.o.db, id, status, reason, this.rt.now());
  }
  health(): HealthReport[] {
    const now = this.rt.now();
    return this.getSources().map((s) => assessHealth(s, now));
  }
  recentRuns(limit = 50, sourceId?: string) {
    const q = this.o.db.db.select().from(ingestRuns);
    return (sourceId ? q.where(eq(ingestRuns.sourceId, sourceId)) : q)
      .orderBy(desc(ingestRuns.startedAt))
      .limit(limit)
      .all();
  }
  async refreshPolicy(sourceId: string) {
    return refreshSourcePolicy(this.o.db, sourceId, this.robots, {
      ...(this.o.fetcher ? { fetcher: this.o.fetcher as never } : {}),
      now: this.rt.now(),
    });
  }

  /** Serialize work per host and bound global concurrency (simple semaphore). */
  private async pool<T, R>(items: T[], worker: (t: T) => Promise<R>): Promise<R[]> {
    const n = Math.max(1, this.o.concurrency ?? 12);
    const out: R[] = new Array(items.length);
    let i = 0;
    const lanes = Array.from({ length: Math.min(n, items.length) }, async () => {
      for (;;) {
        const idx = i++;
        if (idx >= items.length) return;
        out[idx] = await worker(items[idx] as T);
      }
    });
    await Promise.all(lanes);
    return out;
  }

  private async runOne(src: SourceRecord, feed: FeedRecord, force: boolean): Promise<FeedRunResult> {
    if (this.inflight.has(feed.id)) {
      return {
        sourceId: src.id,
        feedUrl: feed.url,
        feedId: feed.id,
        status: "skipped",
        httpStatus: null,
        itemsSeen: 0,
        itemsNew: 0,
        itemsUpdated: 0,
        itemsDropped: 0,
        nearDuplicates: 0,
        dropReasons: {},
        flags: { clamped: 0, fallbackDate: 0, ogFetched: 0, noImage: 0 },
        durationMs: 0,
        error: "already running",
      };
    }
    this.inflight.add(feed.id);
    const host = new URL(feed.url).hostname;
    const prev = this.hostChains.get(host) ?? Promise.resolve();
    const run = prev.catch(() => undefined).then(() => runFeed(this.rt, src, feed, { force }));
    this.hostChains.set(host, run);
    this.activeRuns.add(run);
    try {
      return await run;
    } finally {
      this.activeRuns.delete(run);
      this.inflight.delete(feed.id);
      if (this.hostChains.get(host) === run) this.hostChains.delete(host);
    }
  }

  /** Admin / CLI trigger. Without arguments: every enabled source, regardless of schedule. */
  async runIngest(req: IngestRequest = {}): Promise<IngestSummary> {
    const startedAt = nowIso(this.rt.now());
    const force = req.force ?? !!(req.sourceId || req.feedUrl);
    let list = req.sourceId
      ? [getSource(this.o.db, req.sourceId)].filter((s): s is SourceRecord => !!s)
      : getSources(this.o.db, { enabledOnly: true });
    const jobs: Array<{ s: SourceRecord; f: FeedRecord }> = [];
    for (const s of list) {
      for (const f of s.feeds) {
        if (req.feedUrl && f.url !== req.feedUrl) continue;
        if (!f.enabled && !force) continue;
        jobs.push({ s, f });
      }
    }
    list = [];
    const results = await this.pool(jobs, ({ s, f }) => this.runOne(s, f, force));
    return summarize(results, startedAt);
  }

  /** One scheduler tick: feeds whose nextFetchAt has passed (null = never fetched), bounded batch. */
  async runDue(): Promise<FeedRunResult[]> {
    const now = this.rt.now();
    const rows = this.o.db.db
      .select({ f: sourceFeeds, s: sources })
      .from(sourceFeeds)
      .innerJoin(sources, eq(sources.id, sourceFeeds.sourceId))
      .where(
        and(
          eq(sources.enabled, true),
          eq(sourceFeeds.enabled, true),
          inArray(sources.status, ["active", "error", "blocked"]),
          or(isNull(sourceFeeds.nextFetchAt), lte(sourceFeeds.nextFetchAt, nowIso(now))),
        ),
      )
      .orderBy(sourceFeeds.nextFetchAt)
      .limit(this.o.maxPerTick ?? 40)
      .all();
    const bySource = new Map<string, SourceRecord>();
    const jobs: Array<{ s: SourceRecord; f: FeedRecord }> = [];
    for (const r of rows) {
      let s = bySource.get(r.s.id);
      if (!s) {
        s = getSource(this.o.db, r.s.id) ?? undefined;
        if (!s) continue;
        bySource.set(r.s.id, s);
      }
      const f = s.feeds.find((x) => x.id === r.f.id);
      if (f) jobs.push({ s, f });
    }
    const results = await this.pool(jobs, ({ s, f }) => this.runOne(s, f, false));
    const fresh = results.reduce((n, r) => n + r.itemsNew, 0);
    if (fresh > 0) {
      try {
        this.o.onNewItems?.(fresh);
      } catch {
        /* a failing listener must never break ingestion */
      }
    }
    return results;
  }

  /** Start the scheduler (jittered tick). Safe to call once; `stop()` is graceful. */
  async start(): Promise<void> {
    if (this.scheduler) return;
    const sch = new Scheduler({
      store: memoryStore(),
      now: this.rt.now.bind(this.rt),
      onError: (name, err) => this.rt.log.warn({ job: name, err: String(err) }, "ingest tick failed"),
    });
    const tick = this.o.tickMs ?? 30_000;
    sch.add({
      name: "ingest-tick",
      everyMs: tick,
      jitterMs: Math.min(5000, Math.floor(tick / 5)),
      runOnStart: this.o.onBoot ?? false,
      timeoutMs: 10 * 60_000,
      run: async () => {
        await this.runDue();
      },
    });
    this.scheduler = sch;
    await sch.start();
  }

  async stop(): Promise<void> {
    this.abort.abort();
    if (this.scheduler) await this.scheduler.stop(5000);
    this.scheduler = null;
    await Promise.allSettled([...this.activeRuns]);
  }
}

export function createIngestService(o: IngestServiceOptions): IngestService {
  return new IngestService(o);
}

export type { HealthReport } from "./health";
export { assessHealth, nextDelayMs } from "./health";
export { autodiscoverFeeds } from "./intake";
export { normalizeItem } from "./normalize";
export { getSource, getSources, loadSourceFiles, sourcePolicy, syncRegistry } from "./registry";
