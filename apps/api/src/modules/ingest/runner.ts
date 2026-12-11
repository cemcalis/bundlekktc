import { eq } from "drizzle-orm";
import type { AdaDb } from "../../db";
import { newId, nowIso } from "../../db/util";
import type { HostLimiter, RobotsClient, SafeFetchOptions, SafeFetchResult, safeFetch } from "../../lib";
import { FeedFetchError, getAdapter } from "./adapters";
import { ingestRuns, sourceFeeds, sources } from "./db-tables";
import { fastTierDelayMs } from "./fast-tier";
import { BLOCKED_RECHECK_MS, nextDelayMs } from "./health";
import { normalizeItem } from "./normalize";
import type { RecentTitleIndex } from "./normalize/dedupe";
import { OgImageFetcher } from "./og";
import { existingUrlHashes, loadRecentTitles, persistArticles } from "./persist";
import { refreshSourcePolicy } from "./policy";
import { type FeedRecord, getSource, type SourceRecord } from "./registry";
import type { DropReason, FeedRunResult, NormalizedArticle } from "./types";

export interface IngestLogger {
  info(obj: object, msg?: string): void;
  warn(obj: object, msg?: string): void;
}
const noopLog: IngestLogger = { info: () => undefined, warn: () => undefined };

export interface IngestDeps {
  db: AdaDb;
  robots: RobotsClient;
  limiter: HostLimiter;
  fetcher?: (url: string, opts?: SafeFetchOptions) => Promise<SafeFetchResult>;
  fetchOptions?: Partial<SafeFetchOptions>;
  now?: () => number;
  random?: () => number;
  log?: IngestLogger;
  /** og:image fetches allowed per feed run (politeness cap) */
  ogPerRun?: number;
  signal?: AbortSignal;
}

export class IngestRuntime {
  readonly og: OgImageFetcher;
  private policyDay = new Map<string, string>();
  private recent: { at: number; index: RecentTitleIndex } | null = null;
  constructor(readonly deps: IngestDeps) {
    this.og = new OgImageFetcher({
      robots: deps.robots,
      limiter: deps.limiter,
      ...(deps.fetcher ? { fetcher: deps.fetcher as typeof safeFetch } : {}),
      ...(deps.fetchOptions ? { fetchOptions: deps.fetchOptions } : {}),
    });
  }
  now(): number {
    return (this.deps.now ?? Date.now)();
  }
  get log(): IngestLogger {
    return this.deps.log ?? noopLog;
  }
  /** 72 h headline index, reloaded at most every 5 minutes (kept current by persistArticles). */
  recentTitles(): RecentTitleIndex {
    const now = this.now();
    if (!this.recent || now - this.recent.at > 5 * 60_000)
      this.recent = { at: now, index: loadRecentTitles(this.deps.db, now) };
    return this.recent.index;
  }
  async ensurePolicy(sourceId: string): Promise<void> {
    const day = nowIso(this.now()).slice(0, 10);
    if (this.policyDay.get(sourceId) === day) return;
    this.policyDay.set(sourceId, day);
    try {
      await refreshSourcePolicy(this.deps.db, sourceId, this.deps.robots, {
        ...(this.deps.fetcher ? { fetcher: this.deps.fetcher as typeof safeFetch } : {}),
        ...(this.deps.fetchOptions ? { fetchOptions: this.deps.fetchOptions as SafeFetchOptions } : {}),
        now: this.now(),
      });
    } catch (e) {
      this.log.warn({ sourceId, err: String(e) }, "policy refresh failed");
    }
  }
}

function emptyResult(src: SourceRecord, feed: FeedRecord): FeedRunResult {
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
    error: null,
  };
}

const sum = (m: Partial<Record<DropReason, number>>) => Object.values(m).reduce((a, b) => a + (b ?? 0), 0);

export interface RunFeedOptions {
  /** admin trigger: ignore schedule + paused/blocked status (never taken_down/forbidden) */
  force?: boolean;
}

export async function runFeed(
  rt: IngestRuntime,
  srcIn: SourceRecord,
  feed: FeedRecord,
  opts: RunFeedOptions = {},
): Promise<FeedRunResult> {
  const { db, limiter } = rt.deps;
  const started = rt.now();
  const res = emptyResult(srcIn, feed);
  const finish = (patch: Partial<FeedRunResult>): FeedRunResult => {
    Object.assign(res, patch);
    res.durationMs = rt.now() - started;
    recordRun(rt, res, started);
    return res;
  };

  // ---- gates ----
  let src = srcIn;
  if (src.status === "taken_down" || src.policy.reuse === "forbidden")
    return finish({
      status: "skipped",
      error: src.status === "taken_down" ? "source taken down" : "reuse forbidden",
    });
  if (!opts.force && (src.status === "paused" || !src.enabled || !feed.enabled))
    return finish({ status: "skipped", error: "disabled or paused" });
  // Challenged hosts are re-probed (plainly, never bypassed) once a day when the schedule says so.
  const reprobe = !!feed.nextFetchAt && Date.parse(feed.nextFetchAt) <= started;
  if (src.status === "blocked" && !opts.force && !reprobe)
    return finish({ status: "blocked", error: "bot challenge (unavailable)" });
  if (!src.policy.fetchAllowed && !opts.force && !(src.policy.botChallenged && reprobe))
    return finish({ status: "blocked", error: "fetch not allowed by policy" });

  await rt.ensurePolicy(src.id);
  src = getSource(db, src.id) ?? src;
  const cfgFeed = feed.config;
  const target = cfgFeed.type === "html" ? (cfgFeed.html?.listUrl ?? cfgFeed.url) : cfgFeed.url;

  try {
    const pol = await rt.deps.robots.policy(target);
    if (pol.crawlDelay) limiter.setCrawlDelay(new URL(target).hostname, pol.crawlDelay);
    if (!pol.allowed) {
      markFeed(db, feed, { nextFetchAt: nowIso(rt.now() + 6 * 3600_000), lastFetchedAt: nowIso(rt.now()) });
      return finish({ status: "skipped", error: `robots.txt disallows ${new URL(target).pathname}` });
    }
  } catch (e) {
    return finish({ status: "error", error: `robots: ${String(e)}` });
  }

  // ---- fetch + parse ----
  const adapter = getAdapter(cfgFeed.type);
  let items: Awaited<ReturnType<typeof adapter.fetchItems>>;
  try {
    items = await adapter.fetchItems(cfgFeed, {
      source: src.config,
      now: () => rt.now(),
      state: { etag: feed.etag, lastModified: feed.lastModified, contentHash: feed.contentHash },
      limiter,
      ...(rt.deps.fetchOptions ? { fetchOptions: rt.deps.fetchOptions } : {}),
      ...(rt.deps.fetcher ? { fetcher: rt.deps.fetcher } : {}),
      ...(rt.deps.signal ? { signal: rt.deps.signal } : {}),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const fe = e instanceof FeedFetchError ? e : null;
    if (fe?.challenged) {
      db.db
        .update(sources)
        .set({
          status: "blocked",
          pausedReason: "bot challenge (never bypassed)",
          lastError: msg,
          updatedAt: nowIso(rt.now()),
        })
        .where(eq(sources.id, src.id))
        .run();
      markFeed(db, feed, {
        failCount: feed.failCount + 1,
        nextFetchAt: nowIso(rt.now() + BLOCKED_RECHECK_MS),
        lastFetchedAt: nowIso(rt.now()),
      });
      return finish({ status: "blocked", httpStatus: fe.httpStatus, error: msg });
    }
    recordFailure(rt, src, feed, msg);
    return finish({ status: "error", httpStatus: fe?.httpStatus ?? null, error: msg });
  }

  const nowMs = rt.now();
  const normalDelay = nextDelayMs(cfgFeed.intervalMin, 0, rt.deps.random);
  // push-realtime fast tier: top sources are polled every 60-120 s while active (see ./fast-tier.ts)
  const fast = (hadNew: boolean) =>
    fastTierDelayMs(
      {
        feedId: feed.id,
        intervalMin: cfgFeed.intervalMin,
        weight: src.weight,
        kind: src.config.kind,
        hadNew,
      },
      rt.deps.random,
    ) ?? normalDelay;
  if (items.notModified) {
    const delay = fast(false);
    markFeed(db, feed, {
      failCount: 0,
      lastFetchedAt: nowIso(nowMs),
      lastSuccessAt: nowIso(nowMs),
      nextFetchAt: nowIso(nowMs + delay),
      ...(items.contentHash ? { contentHash: items.contentHash } : {}),
    });
    recordSuccess(rt, src, null);
    return finish({ status: "not_modified", httpStatus: items.httpStatus });
  }

  // ---- normalize ----
  res.itemsSeen = items.items.length;
  const drops: Partial<Record<DropReason, number>> = {};
  let kept: NormalizedArticle[] = [];
  for (const raw of items.items) {
    const n = normalizeItem(raw, { source: src.config, feed: cfgFeed, now: nowMs, policy: src.policy });
    if (!n.ok) drops[n.reason] = (drops[n.reason] ?? 0) + 1;
    else kept.push(n.article);
  }
  // newest first, then cap (pinned/old items inside feeds never crowd out fresh ones)
  kept.sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0));
  const seenUrls = new Set<string>();
  kept = kept.filter((a) => (seenUrls.has(a.urlHash) ? false : (seenUrls.add(a.urlHash), true)));
  if (kept.length > cfgFeed.maxItems) {
    drops["over-cap"] = (drops["over-cap"] ?? 0) + (kept.length - cfgFeed.maxItems);
    kept = kept.slice(0, cfgFeed.maxItems);
  }
  for (const a of kept) {
    if (a.publishedFlag === "clamped") res.flags.clamped++;
    if (a.publishedFlag === "fallback") res.flags.fallbackDate++;
  }

  // ---- og:image fallback for NEW articles without any usable image ----
  if (cfgFeed.ogImageFallback && src.policy.ogImageAllowed) {
    const known = existingUrlHashes(
      db,
      src.id,
      kept.filter((a) => a.images.length === 0).map((a) => a.urlHash),
    );
    let budget = rt.deps.ogPerRun ?? 12;
    for (const a of kept) {
      if (budget <= 0) break;
      if (a.images.length > 0 || known.has(a.urlHash)) continue;
      budget--;
      const og = await rt.og.fetch(a.url);
      if (og) {
        a.images.push({ url: og, kind: "og", allowed: true });
        res.flags.ogFetched++;
      }
    }
  }
  res.flags.noImage = kept.filter((a) => a.images.length === 0).length;

  const p = persistArticles(db, { id: src.id, region: src.config.region }, kept, {
    now: nowMs,
    index: rt.recentTitles(),
    feedId: feed.id,
  });
  for (const [k, v] of Object.entries(p.dropped))
    drops[k as DropReason] = (drops[k as DropReason] ?? 0) + (v ?? 0);

  const delay = fast(p.newIds.length > 0);
  markFeed(db, feed, {
    failCount: 0,
    etag: items.etag,
    lastModified: items.lastModified,
    contentHash: items.contentHash,
    lastFetchedAt: nowIso(nowMs),
    lastSuccessAt: nowIso(nowMs),
    lastItemCount: kept.length,
    nextFetchAt: nowIso(nowMs + delay),
  });
  recordSuccess(rt, src, p.newestPublishedAt);
  rt.log.info({ source: src.id, feed: feed.url, new: p.newIds.length, seen: res.itemsSeen }, "ingest ok");
  return finish({
    status: "ok",
    httpStatus: items.httpStatus,
    itemsNew: p.newIds.length,
    itemsUpdated: p.updated,
    itemsDropped: sum(drops),
    nearDuplicates: p.nearDuplicates,
    dropReasons: drops,
  });
}

// ------------------------------------------------------------------------------------------

type FeedPatch = Partial<typeof sourceFeeds.$inferInsert>;
function markFeed(db: AdaDb, feed: FeedRecord, patch: FeedPatch): void {
  db.db
    .update(sourceFeeds)
    .set({ ...patch, updatedAt: nowIso() })
    .where(eq(sourceFeeds.id, feed.id))
    .run();
}

function maxFailCount(db: AdaDb, sourceId: string): number {
  const r = db.sqlite
    .prepare("SELECT COALESCE(MAX(fail_count), 0) AS m FROM source_feeds WHERE source_id = ? AND enabled = 1")
    .get(sourceId) as { m: number };
  return r.m;
}

function recordSuccess(rt: IngestRuntime, src: SourceRecord, newestPublishedAt: string | null): void {
  const { db } = rt.deps;
  const ts = nowIso(rt.now());
  const lastItemAt =
    newestPublishedAt && (!src.lastItemAt || newestPublishedAt > src.lastItemAt)
      ? newestPublishedAt
      : src.lastItemAt;
  const status = src.status === "error" || src.status === "blocked" ? "active" : src.status;
  db.db
    .update(sources)
    .set({
      consecutiveFailures: maxFailCount(db, src.id),
      lastSuccessAt: ts,
      lastItemAt,
      lastError: null,
      status,
      pausedReason: status === "active" ? null : src.pausedReason,
      updatedAt: ts,
    })
    .where(eq(sources.id, src.id))
    .run();
}

function recordFailure(rt: IngestRuntime, src: SourceRecord, feed: FeedRecord, msg: string): void {
  const { db } = rt.deps;
  const fails = feed.failCount + 1;
  const now = rt.now();
  markFeed(db, feed, {
    failCount: fails,
    lastFetchedAt: nowIso(now),
    nextFetchAt: nowIso(now + nextDelayMs(feed.config.intervalMin, fails, rt.deps.random)),
  });
  const consecutive = maxFailCount(db, src.id);
  db.db
    .update(sources)
    .set({
      consecutiveFailures: consecutive,
      lastError: msg.slice(0, 500),
      status: src.status === "active" && consecutive >= 5 ? "error" : src.status,
      updatedAt: nowIso(now),
    })
    .where(eq(sources.id, src.id))
    .run();
  rt.log.warn({ source: src.id, feed: feed.url, fails, err: msg }, "ingest failed");
}

function recordRun(rt: IngestRuntime, r: FeedRunResult, started: number): void {
  try {
    rt.deps.db.db
      .insert(ingestRuns)
      .values({
        id: newId(started),
        sourceId: r.sourceId,
        feedId: r.feedId,
        startedAt: nowIso(started),
        finishedAt: nowIso(started + r.durationMs),
        status: r.status,
        httpStatus: r.httpStatus,
        itemsSeen: r.itemsSeen,
        itemsNew: r.itemsNew,
        itemsUpdated: r.itemsUpdated,
        itemsDropped: r.itemsDropped,
        durationMs: r.durationMs,
        error: r.error ? r.error.slice(0, 500) : null,
      })
      .run();
  } catch (e) {
    rt.log.warn({ err: String(e) }, "could not record ingest run");
  }
}
