import { createHash, createHmac, randomBytes } from "node:crypto";
import {
  CHANNEL_CLASSES,
  type ChannelAttributionRow,
  type ChannelClass,
  type DailyMetricRow,
  type DayRange,
  type EventBatch,
  foldTr,
  KKTC_TIME_ZONE,
  type MetricFilter,
  RETENTION_DAYS,
  SHARE_TARGETS,
  SURFACES,
  type TopStoryRow,
} from "@ada/shared";
import { newId, nowIso } from "../../db/util";
import type { Deps } from "../content/types";

export type { Deps };

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------------------------------------
// days, salts, hashes
// ---------------------------------------------------------------------------------------------------------

export const utcDayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

const kktcFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: KKTC_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
/** KKTC civil day (YYYY-MM-DD) of an instant: the reporting day of every aggregate. */
export const kktcDayOf = (ms: number): string => kktcFmt.format(new Date(ms));

export const addDays = (ymd: string, n: number): string => {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

let ephemeralSecret: string | null = null;
/**
 * `ADA_ANALYTICS_SECRET` (env). Without it a random per-process secret is used: hashes still work within a day
 * (and are even less linkable), they just do not survive a restart. Production must set the variable.
 */
export function analyticsSecret(): string {
  const env = process.env.ADA_ANALYTICS_SECRET;
  if (env && env.length >= 16) return env;
  ephemeralSecret ??= randomBytes(32).toString("hex");
  return ephemeralSecret;
}

/** daily salt = HMAC(secret, utcDay) */
export const dailySalt = (secret: string, utcDay: string): string =>
  createHmac("sha256", secret).update(utcDay).digest("hex");
/** actorHash = sha256(analyticsId + HMAC(secret, utcDay)): unlinkable across days and to any device token. */
export const actorHashOf = (secret: string, analyticsId: string, utcDay: string): string =>
  createHash("sha256")
    .update(analyticsId + dailySalt(secret, utcDay))
    .digest("hex");

// ---------------------------------------------------------------------------------------------------------
// prop validation (no free text, no PII)
// ---------------------------------------------------------------------------------------------------------

const SLUG = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const SHORT_ID = /^[0-9a-z]{8}$/;
const UTM = /^[a-z0-9][a-z0-9_.:-]{0,31}$/;

type Shape = "slug" | "shortId" | "surface" | "position" | "shareTarget" | "utm" | "bool" | "query";
const SHAPES: Record<string, Shape> = {
  id: "slug",
  shortId: "shortId",
  storyId: "shortId",
  articleId: "shortId",
  sourceId: "slug",
  category: "slug",
  topic: "slug",
  district: "slug",
  surface: "surface",
  position: "position",
  target: "shareTarget",
  utm_source: "utm",
  channel: "utm",
  variant: "slug",
  placement: "slug",
  on: "bool",
  q: "query",
};

function checkShape(shape: Shape, v: unknown): string | number | boolean | null {
  switch (shape) {
    case "slug":
      return typeof v === "string" && SLUG.test(v) ? v : null;
    case "shortId":
      return typeof v === "string" && SHORT_ID.test(v) ? v : null;
    case "surface":
      return typeof v === "string" && (SURFACES as readonly string[]).includes(v) ? v : null;
    case "shareTarget":
      return typeof v === "string" && (SHARE_TARGETS as readonly string[]).includes(v) ? v : null;
    case "position":
      return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 500 ? v : null;
    case "utm":
      return typeof v === "string" && UTM.test(v.toLowerCase()) ? v.toLowerCase() : null;
    case "bool":
      return typeof v === "boolean" ? v : null;
    case "query":
      return typeof v === "string" ? v : null;
  }
}

/** Referrer class from `utm_source` only (never IP, never a full referrer URL). */
export function classifyChannel(utm: string | null | undefined): ChannelClass {
  const u = (utm ?? "").trim().toLowerCase();
  if (!u || u === "direct" || u === "none" || u === "(direct)") return "direct";
  if (/whats|^wa($|[._:-])|^wapp/.test(u)) return "whatsapp";
  if (/facebook|^fb($|[._:-])|^fbook/.test(u)) return "facebook";
  if (/instagram|^ig($|[._:-])|^insta/.test(u)) return "instagram";
  if (/google|^goog|^gws/.test(u)) return "google";
  return "other";
}

/**
 * Search queries are the one piece of user text we count, and only in aggregate: folded, short, and refused when
 * they look like contact data, identifiers, urls or names with numbers. Returns null when not safe to count.
 */
export function normalizeSearchQuery(raw: string): string | null {
  const q = foldTr(raw).replace(/\s+/g, " ").trim();
  if (q.length < 2 || q.length > 40) return null;
  if (!/^[\p{L}\p{N} '-]+$/u.test(q)) return null; // blocks @ : / . + etc.
  if (q.split(" ").length > 4) return null;
  if (/http|www|com$|net$/.test(q)) return null;
  if ((q.match(/\d/g) ?? []).length > 4) return null;
  return q;
}

export interface CleanEvent {
  props: Record<string, string | number | boolean>;
  query: string | null;
}

/**
 * Keeps whitelisted keys with strict value shapes. Returns null (event dropped) when a whitelisted key carries an
 * invalid value: a client bug or an attempt to smuggle text. Unknown keys are discarded silently. `q` is lifted out
 * of the props (counted in aggregate only) and `utm_source`/`channel` are replaced by the derived class.
 */
export function cleanProps(name: string, props: Record<string, unknown>): CleanEvent | null {
  const out: Record<string, string | number | boolean> = {};
  let utm: string | null = null;
  let query: string | null = null;
  for (const [k, v] of Object.entries(props)) {
    const shape = SHAPES[k];
    if (!shape) continue;
    if (shape === "query") {
      if (name === "search" && typeof v === "string") query = normalizeSearchQuery(v);
      continue;
    }
    const ok = checkShape(shape, v);
    if (ok === null) return null;
    if (k === "utm_source" || k === "channel") utm = String(ok);
    else out[k] = ok;
  }
  if (utm !== null) out.channel = classifyChannel(utm);
  return { props: out, query };
}

// ---------------------------------------------------------------------------------------------------------
// ingestion
// ---------------------------------------------------------------------------------------------------------

const MAX_PAST_MS = 48 * 3_600_000;
const MAX_FUTURE_MS = 5 * 60_000;

/**
 * Stores a batch; returns how many events were accepted. `utcDay` overrides the salt day (default: receive day);
 * the reporting `day` of each event is the KKTC civil day of its (clamped) timestamp.
 */
export function recordEvents(deps: Deps, batch: EventBatch, utcDay?: string): number {
  const now = deps.clock.now();
  const secret = analyticsSecret();
  const salt = utcDay ?? utcDayOf(now);
  const actor = actorHashOf(secret, batch.analyticsId, salt);
  const session = createHash("sha256")
    .update(batch.sessionId + dailySalt(secret, salt))
    .digest("hex");
  const { sqlite } = deps.db;
  const ins = sqlite.prepare(
    `INSERT INTO analytics_events_raw (id, day, at, actor_hash, session_hash, name, platform, app_version, props, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const bumpQuery = sqlite.prepare(
    `INSERT INTO analytics_daily (day, metric, dim_kind, dim_value, channel, count, uniques)
     VALUES (?, 'search_query', 'query', ?, 'direct', 1, 0)
     ON CONFLICT (day, metric, dim_kind, dim_value, channel) DO UPDATE SET count = count + 1`,
  );
  let accepted = 0;
  sqlite.transaction(() => {
    for (const ev of batch.events) {
      const clean = cleanProps(ev.name, ev.props);
      if (!clean) continue;
      let at = Date.parse(ev.at);
      if (!Number.isFinite(at) || at > now + MAX_FUTURE_MS || at < now - MAX_PAST_MS) at = now;
      const day = kktcDayOf(at);
      ins.run(
        newId(now),
        day,
        nowIso(at),
        actor,
        session,
        ev.name,
        batch.platform,
        batch.appVersion ?? null,
        JSON.stringify(clean.props),
        nowIso(now),
      );
      if (clean.query) bumpQuery.run(day, clean.query);
      accepted++;
    }
  })();
  return accepted;
}

/** Server-side events (link clicks, push opens...) carry no actor: a constant `server` hash, excluded from uniques. */
export function trackServerEvent(deps: Deps, name: string, props: Record<string, unknown> = {}): boolean {
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(name)) return false;
  const clean = cleanProps(name, props);
  if (!clean) return false;
  const now = deps.clock.now();
  const marker = createHash("sha256")
    .update(`server${dailySalt(analyticsSecret(), utcDayOf(now))}`)
    .digest("hex");
  deps.db.sqlite
    .prepare(
      `INSERT INTO analytics_events_raw (id, day, at, actor_hash, session_hash, name, platform, app_version, props, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'server', NULL, ?, ?)`,
    )
    .run(
      newId(now),
      kktcDayOf(now),
      nowIso(now),
      marker,
      marker,
      name,
      JSON.stringify(clean.props),
      nowIso(now),
    );
  if (clean.query) {
    deps.db.sqlite
      .prepare(
        `INSERT INTO analytics_daily (day, metric, dim_kind, dim_value, channel, count, uniques)
         VALUES (?, 'search_query', 'query', ?, 'direct', 1, 0)
         ON CONFLICT (day, metric, dim_kind, dim_value, channel) DO UPDATE SET count = count + 1`,
      )
      .run(kktcDayOf(now), clean.query);
  }
  return true;
}

// ---------------------------------------------------------------------------------------------------------
// daily rollup
// ---------------------------------------------------------------------------------------------------------

interface RawEvent {
  name: string;
  platform: string;
  actor_hash: string;
  session_hash: string;
  props: string | null;
}
interface Agg {
  count: number;
  actors: Set<string>;
}

/**
 * Rebuilds every aggregate of one KKTC civil day from the raw rows (idempotent). `search_query` rows are written at
 * ingestion and left alone. A day whose raw rows were already purged keeps its aggregates.
 */
export function rollupDaily(deps: Deps, day: string): void {
  const { sqlite } = deps.db;
  const events = sqlite
    .prepare(
      "SELECT name, platform, actor_hash, session_hash, props FROM analytics_events_raw WHERE day = ? ORDER BY at, rowid",
    )
    .all(day) as RawEvent[];
  if (events.length === 0) return;

  const parsed = events.map((e) => ({
    ...e,
    p: (e.props ? JSON.parse(e.props) : {}) as Record<string, string | number | boolean>,
  }));
  // The first attributed event of a session attributes the whole session (share links open the app/page once).
  const sessionChannel = new Map<string, string>();
  for (const e of parsed) {
    const c = e.p.channel;
    if (typeof c === "string" && !sessionChannel.has(e.session_hash)) sessionChannel.set(e.session_hash, c);
  }

  const agg = new Map<string, Agg & { metric: string; dimKind: string; dimValue: string; channel: string }>();
  const add = (metric: string, dimKind: string, dimValue: string, channel: string, actor: string | null) => {
    const key = [metric, dimKind, dimValue, channel].join("\u0000");
    let a = agg.get(key);
    if (!a) {
      a = { metric, dimKind, dimValue, channel, count: 0, actors: new Set() };
      agg.set(key, a);
    }
    a.count++;
    if (actor) a.actors.add(actor);
  };
  const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);

  for (const e of parsed) {
    const p = e.p;
    const ch = str(p.channel) ?? sessionChannel.get(e.session_hash) ?? "direct";
    const actor = e.platform === "server" ? null : e.actor_hash;
    const storyId = str(p.storyId) ?? str(p.shortId) ?? str(p.id);
    const articleId = str(p.articleId) ?? str(p.shortId) ?? str(p.id);
    const category = str(p.category);
    const sourceId = str(p.sourceId);
    switch (e.name) {
      case "story_open":
        if (storyId) add("story_view", "story", storyId, ch, actor);
        if (category) add("category_view", "category", category, ch, actor);
        break;
      case "article_open":
        if (articleId) add("article_view", "article", articleId, ch, actor);
        if (sourceId) add("source_view", "source", sourceId, ch, actor);
        if (category) add("category_view", "category", category, ch, actor);
        break;
      case "feed_view":
        add("feed_view", "surface", str(p.surface) ?? "other", ch, actor);
        if (category) add("category_view", "category", category, ch, actor);
        break;
      case "app_open":
        add("app_open", "platform", e.platform, ch, actor);
        break;
      case "outbound_click":
        if (sourceId) add("outbound_click", "source", sourceId, ch, actor);
        if (storyId) add("outbound_click", "story", storyId, ch, actor);
        break;
      case "summary_expand":
        if (storyId) add("summary_open", "story", storyId, ch, actor);
        break;
      case "share": {
        const sid = str(p.storyId);
        const aid = str(p.articleId);
        if (sid) add("share", "story", sid, ch, actor);
        else if (aid) add("share", "article", aid, ch, actor);
        else if (storyId) add("share", "story", storyId, ch, actor);
        add("share_platform", "platform", str(p.target) ?? "other", ch, actor);
        break;
      }
      case "search":
        add("search", "none", "", ch, actor);
        break;
      default:
        add(e.name, "none", "", ch, actor);
    }
    if (actor) {
      add("active_actors", "none", "", ch, actor);
      add("active_actors", "none", "", "all", actor);
    }
  }

  const del = sqlite.prepare("DELETE FROM analytics_daily WHERE day = ? AND metric <> 'search_query'");
  const ins = sqlite.prepare(
    `INSERT INTO analytics_daily (day, metric, dim_kind, dim_value, channel, count, uniques)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  sqlite.transaction(() => {
    del.run(day);
    for (const a of agg.values()) {
      const isActors = a.metric === "active_actors";
      ins.run(
        day,
        a.metric,
        a.dimKind,
        a.dimValue,
        a.channel,
        isActors ? a.actors.size : a.count,
        a.actors.size,
      );
    }
  })();
}

/** Re-rolls the KKTC day of `now` and the previous one (late events, clock skew, day boundary). */
export function rollupRecent(deps: Deps): string[] {
  const today = kktcDayOf(deps.clock.now());
  const days = [addDays(today, -1), today];
  for (const d of days) rollupDaily(deps, d);
  return days;
}

// ---------------------------------------------------------------------------------------------------------
// retention
// ---------------------------------------------------------------------------------------------------------

export function runRetention(deps: Deps, now: Date): { rawDeleted: number } {
  const cut = nowIso(now.getTime() - RETENTION_DAYS.rawAnalytics * DAY_MS);
  const r = deps.db.sqlite.prepare("DELETE FROM analytics_events_raw WHERE created_at < ?").run(cut);
  return { rawDeleted: r.changes };
}

// ---------------------------------------------------------------------------------------------------------
// read helpers (admin module)
// ---------------------------------------------------------------------------------------------------------

export function getDailyMetrics(deps: Deps, range: DayRange, filters: MetricFilter = {}): DailyMetricRow[] {
  const rows = deps.db.sqlite
    .prepare(
      `SELECT day, metric, dim_kind, dim_value, channel, count, uniques FROM analytics_daily
       WHERE day BETWEEN @from AND @to
         AND (@metric IS NULL OR metric = @metric) AND (@dimKind IS NULL OR dim_kind = @dimKind)
         AND (@dimValue IS NULL OR dim_value = @dimValue) AND (@channel IS NULL OR channel = @channel)
       ORDER BY day, metric, dim_kind, dim_value, channel`,
    )
    .all({
      from: range.from,
      to: range.to,
      metric: filters.metric ?? null,
      dimKind: filters.dimKind ?? null,
      dimValue: filters.dimValue ?? null,
      channel: filters.channel ?? null,
    }) as {
    day: string;
    metric: string;
    dim_kind: string;
    dim_value: string;
    channel: string;
    count: number;
    uniques: number;
  }[];
  return rows.map((r) => ({
    day: r.day,
    metric: r.metric,
    dimKind: r.dim_kind,
    dimValue: r.dim_value,
    channel: r.channel,
    count: r.count,
    uniques: r.uniques,
  }));
}

export function topStories(deps: Deps, range: DayRange, limit = 10): TopStoryRow[] {
  const rows = deps.db.sqlite
    .prepare(
      `SELECT d.dim_value AS short_id,
              SUM(CASE WHEN d.metric = 'story_view' THEN d.count ELSE 0 END) AS views,
              SUM(CASE WHEN d.metric = 'share' THEN d.count ELSE 0 END) AS shares,
              SUM(CASE WHEN d.metric = 'summary_open' THEN d.count ELSE 0 END) AS opens,
              s.original_title AS title, s.slug AS slug
       FROM analytics_daily d LEFT JOIN stories s ON s.short_id = d.dim_value
       WHERE d.day BETWEEN ? AND ? AND d.dim_kind = 'story' AND d.metric IN ('story_view','share','summary_open')
       GROUP BY d.dim_value HAVING views > 0 OR shares > 0
       ORDER BY views DESC, shares DESC, d.dim_value LIMIT ?`,
    )
    .all(range.from, range.to, limit) as {
    short_id: string;
    views: number;
    shares: number;
    opens: number;
    title: string | null;
    slug: string | null;
  }[];
  return rows.map((r) => ({
    shortId: r.short_id,
    headline: r.title,
    path: r.slug ? `/haber/${r.slug}-${r.short_id}` : null,
    views: r.views,
    shares: r.shares,
    summaryOpens: r.opens,
  }));
}

export function channelAttribution(deps: Deps, range: DayRange): ChannelAttributionRow[] {
  const rows = deps.db.sqlite
    .prepare(
      `SELECT channel,
              SUM(CASE WHEN metric = 'app_open' THEN count ELSE 0 END) AS opens,
              SUM(CASE WHEN metric IN ('story_view','article_view') THEN count ELSE 0 END) AS views,
              SUM(CASE WHEN metric = 'share' THEN count ELSE 0 END) AS shares
       FROM analytics_daily WHERE day BETWEEN ? AND ? GROUP BY channel`,
    )
    .all(range.from, range.to) as { channel: string; opens: number; views: number; shares: number }[];
  // `uniques` = sum over days of distinct actors per channel (actor-days: actors cannot be linked across days).
  const uniq = deps.db.sqlite
    .prepare(
      `SELECT channel, SUM(uniques) AS u FROM analytics_daily
       WHERE day BETWEEN ? AND ? AND metric = 'active_actors' GROUP BY channel`,
    )
    .all(range.from, range.to) as { channel: string; u: number }[];
  const by = new Map(rows.map((r) => [r.channel, r]));
  const u = new Map(uniq.map((r) => [r.channel, r.u]));
  return CHANNEL_CLASSES.map((c) => ({
    channel: c,
    opens: by.get(c)?.opens ?? 0,
    views: by.get(c)?.views ?? 0,
    shares: by.get(c)?.shares ?? 0,
    uniques: u.get(c) ?? 0,
  }));
}

/** Trending searches. k-anonymity: queries seen fewer than `minCount` times in the range are never returned. */
export function topSearchQueries(
  deps: Deps,
  range: DayRange,
  o: { limit?: number; minCount?: number } = {},
): { query: string; count: number }[] {
  return deps.db.sqlite
    .prepare(
      `SELECT dim_value AS query, SUM(count) AS count FROM analytics_daily
       WHERE day BETWEEN ? AND ? AND metric = 'search_query' GROUP BY dim_value HAVING SUM(count) >= ?
       ORDER BY count DESC, dim_value LIMIT ?`,
    )
    .all(range.from, range.to, o.minCount ?? 3, o.limit ?? 20) as { query: string; count: number }[];
}
