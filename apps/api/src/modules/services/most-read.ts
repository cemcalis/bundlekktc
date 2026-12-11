import type Database from "better-sqlite3";

/**
 * "En çok okunan": stories that REAL readers opened in the last 48 hours (analytics_daily counters).
 * Honest by construction: a story needs at least MIN_READS recorded opens to qualify, at most TOP_N are
 * returned, and a quiet day returns an empty list (the apps then show no label at all).
 */
export const MOST_READ_MIN_READS = 10;
export const MOST_READ_TOP_N = 5;
const WINDOW_DAYS = 2;

export interface MostReadItem {
  shortId: string;
  reads: number;
}

export function queryMostRead(
  sqlite: Database.Database,
  now: number,
  opts: { minReads?: number; topN?: number } = {},
): MostReadItem[] {
  const minReads = opts.minReads ?? MOST_READ_MIN_READS;
  const topN = opts.topN ?? MOST_READ_TOP_N;
  const since = new Date(now - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  try {
    // dim_value is the story short id or id, depending on the client that sent the event: fold both onto short_id.
    const rows = sqlite
      .prepare(
        `SELECT s.short_id AS shortId, SUM(a.count) AS reads
           FROM analytics_daily a
           JOIN stories s ON s.short_id = a.dim_value OR s.id = a.dim_value
          WHERE a.dim_kind = 'story' AND a.day >= ? AND a.metric IN ('story_view', 'story_open', 'view')
            AND s.state = 'visible'
          GROUP BY s.short_id
         HAVING SUM(a.count) >= ?
          ORDER BY reads DESC, s.short_id ASC
          LIMIT ?`,
      )
      .all(since, minReads, topN) as MostReadItem[];
    return rows;
  } catch {
    // analytics tables may be missing in a minimal database
    return [];
  }
}
