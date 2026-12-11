import type { AdminDeps } from "./types";

/**
 * Feed freshness board (G32 silent sources, G37 image coverage, G18 ingest lag).
 * Pure SQL over `articles` / `article_images`; no schema change. A source is "silent" when it has gone quiet for
 * longer than 3x its own median publishing gap (at least 2 h), judged on its last 30 days of visible articles.
 */
const HOUR = 3_600_000;
const MIN_HISTORY = 8;
const WINDOW_DAYS = 30;
const SILENT_FACTOR = 3;
const SILENT_FLOOR_H = 2;
const SILENT_CEIL_H = 72;

export interface SourceFreshness {
  sourceId: string;
  name: string;
  articles30d: number;
  medianGapHours: number | null;
  lastPublishedAt: string | null;
  silentHours: number | null;
  thresholdHours: number | null;
  silent: boolean;
  /** Share (0-100) of the last 7 days' visible articles that have an allowed image; null without articles. */
  imageCoveragePct: number | null;
  articles7d: number;
}

export interface FreshnessReport {
  generatedAt: string;
  silentSources: number;
  /** Most of the sources with history went quiet together: the pipeline (ingest, network) is the suspect, not each publisher. */
  systemic: boolean;
  images: {
    articles7d: number;
    withImage: number;
    coveragePct: number | null;
    worstSources: { sourceId: string; name: string; coveragePct: number; articles7d: number }[];
  };
  /** published_at -> fetched_at over the last 24 h (clock-skew rows outside 0..24 h dropped). */
  ingestLag: { sample: number; medianMin: number | null; p95Min: number | null };
  sources: SourceFreshness[];
}

export const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};
export const percentile = (xs: number[], p: number): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))] as number;
};

/** Silent when the quiet spell exceeds `factor` x median gap, bounded to [floor, ceil] hours. Exported for tests. */
export function silenceThresholdHours(medianGapH: number): number {
  return Math.min(SILENT_CEIL_H, Math.max(SILENT_FLOOR_H, SILENT_FACTOR * medianGapH));
}

/** Five or more silent sources AND at least 60 % of those with enough history. Exported for tests. */
export const isSystemic = (silent: number, judged: number): boolean =>
  silent >= 5 && judged > 0 && silent / judged >= 0.6;

const round1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);

export function freshnessReport(deps: AdminDeps): FreshnessReport {
  const sqlite = deps.db.sqlite;
  const now = deps.clock.now();
  const since30 = new Date(now - WINDOW_DAYS * 24 * HOUR).toISOString();
  const since7 = new Date(now - 7 * 24 * HOUR).toISOString();
  const since24 = new Date(now - 24 * HOUR).toISOString();

  const srcs = sqlite.prepare("SELECT id, name FROM sources WHERE enabled = 1 ORDER BY name").all() as {
    id: string;
    name: string;
  }[];
  const pubs = sqlite
    .prepare(
      "SELECT source_id AS s, published_at AS p FROM articles WHERE state = 'visible' AND published_at >= ? AND published_at <= ? ORDER BY source_id, published_at",
    )
    .all(since30, new Date(now).toISOString()) as { s: string; p: string }[];
  const bySource = new Map<string, number[]>();
  for (const r of pubs) {
    const t = Date.parse(r.p);
    if (Number.isNaN(t)) continue;
    const a = bySource.get(r.s);
    if (a) a.push(t);
    else bySource.set(r.s, [t]);
  }
  const img = new Map(
    (
      sqlite
        .prepare(
          `SELECT a.source_id AS s, COUNT(*) AS n,
                  SUM(EXISTS (SELECT 1 FROM article_images i WHERE i.article_id = a.id AND i.allowed = 1 AND i.purged_at IS NULL)) AS withImg
           FROM articles a WHERE a.state = 'visible' AND a.published_at >= ? GROUP BY a.source_id`,
        )
        .all(since7) as { s: string; n: number; withImg: number }[]
    ).map((r) => [r.s, r]),
  );

  const sources: SourceFreshness[] = srcs.map((s) => {
    const times = bySource.get(s.id) ?? [];
    const gaps: number[] = [];
    for (let i = 1; i < times.length; i++)
      gaps.push(((times[i] as number) - (times[i - 1] as number)) / HOUR);
    const med = times.length >= MIN_HISTORY ? median(gaps.filter((g) => g > 0)) : null;
    const last = times.length ? (times[times.length - 1] as number) : null;
    const silentH = last == null ? null : (now - last) / HOUR;
    const threshold = med == null ? null : silenceThresholdHours(med);
    const im = img.get(s.id);
    return {
      sourceId: s.id,
      name: s.name,
      articles30d: times.length,
      medianGapHours: round1(med),
      lastPublishedAt: last == null ? null : new Date(last).toISOString(),
      silentHours: round1(silentH),
      thresholdHours: round1(threshold),
      silent: threshold != null && silentH != null && silentH > threshold,
      imageCoveragePct: im && im.n > 0 ? Math.round((im.withImg / im.n) * 100) : null,
      articles7d: im?.n ?? 0,
    };
  });

  const total7 = [...img.values()].reduce((a, r) => a + r.n, 0);
  const with7 = [...img.values()].reduce((a, r) => a + (r.withImg ?? 0), 0);
  const worst = sources
    .filter((s) => s.imageCoveragePct != null && s.articles7d >= 5)
    .sort((a, b) => (a.imageCoveragePct as number) - (b.imageCoveragePct as number))
    .slice(0, 5)
    .map((s) => ({
      sourceId: s.sourceId,
      name: s.name,
      coveragePct: s.imageCoveragePct as number,
      articles7d: s.articles7d,
    }));

  const lagRows = sqlite
    .prepare(
      "SELECT published_at AS p, fetched_at AS f FROM articles WHERE state = 'visible' AND fetched_at >= ?",
    )
    .all(since24) as { p: string; f: string }[];
  const lags = lagRows
    .map((r) => (Date.parse(r.f) - Date.parse(r.p)) / 60_000)
    .filter((m) => Number.isFinite(m) && m >= 0 && m <= 24 * 60);

  const silentCount = sources.filter((s) => s.silent).length;
  const judged = sources.filter((s) => s.thresholdHours != null).length;
  return {
    generatedAt: new Date(now).toISOString(),
    silentSources: silentCount,
    systemic: isSystemic(silentCount, judged),
    images: {
      articles7d: total7,
      withImage: with7,
      coveragePct: total7 > 0 ? Math.round((with7 / total7) * 100) : null,
      worstSources: worst,
    },
    ingestLag: {
      sample: lags.length,
      medianMin: round1(median(lags)),
      p95Min: round1(percentile(lags, 0.95)),
    },
    sources,
  };
}
