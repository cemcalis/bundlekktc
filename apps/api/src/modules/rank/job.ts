import type { AdaDb } from "../../db";
import { nowIso } from "../../db/util";
import {
  computeHeat,
  detectBreaking,
  type FeaturedCandidate,
  pickFeatured,
  popularityScore,
  RANK_PARAMS,
  type SourceReport,
} from "./scoring";

interface StoryRow {
  id: string;
  short_id: string;
  category: string;
  last_published_at: string;
  first_published_at: string;
  sensitive_class: string | null;
  election_political: number;
  ai_blocked: number;
  is_breaking: number;
  breaking_at: string | null;
  view_count: number;
  pinned_until: string | null;
  lead_source: string | null;
  has_image: number;
}
interface MemberRow {
  story_id: string;
  source_id: string;
  weight: number;
  kind: string;
  published_at: string;
}

export interface RankRunStats {
  stories: number;
  breaking: number;
  featured: number;
  durationMs: number;
}

/** Analytics counters by story shortId/id for the last 3 days (empty when the analytics module has no data yet). */
function analyticsCounters(
  handle: AdaDb,
  now: number,
): { views: Map<string, number>; shares: Map<string, number> } {
  const views = new Map<string, number>();
  const shares = new Map<string, number>();
  try {
    const since = new Date(now - 3 * 86_400_000).toISOString().slice(0, 10);
    const rows = handle.sqlite
      .prepare(
        `SELECT metric, dim_value, SUM(count) AS n FROM analytics_daily
         WHERE dim_kind = 'story' AND day >= ? AND metric IN ('story_view','story_open','view','share','story_share')
         GROUP BY metric, dim_value`,
      )
      .all(since) as { metric: string; dim_value: string; n: number }[];
    for (const r of rows) {
      const m = r.metric.includes("share") ? shares : views;
      m.set(r.dim_value, (m.get(r.dim_value) ?? 0) + r.n);
    }
  } catch {
    // analytics tables may not exist in minimal databases
  }
  return { views, shares };
}

/**
 * Recomputes heat, popularity, breaking and featured flags for stories whose last article is within 7 days.
 * Idempotent; cheap enough to run every 2 minutes.
 */
export function refreshRanks(handle: AdaDb, o: { now?: number; electionMode?: boolean } = {}): RankRunStats {
  const t0 = performance.now();
  const now = o.now ?? Date.now();
  const nowS = nowIso(now);
  const { sqlite } = handle;
  const since = new Date(now - 7 * 86_400_000).toISOString();
  const stories = sqlite
    .prepare(
      `SELECT s.id, s.short_id, s.category, s.last_published_at, s.first_published_at, s.sensitive_class, s.election_political,
              s.ai_blocked, s.is_breaking, s.breaking_at, s.view_count, s.pinned_until,
              (SELECT a.source_id FROM articles a WHERE a.id = s.lead_article_id) AS lead_source,
              EXISTS (SELECT 1 FROM article_images i WHERE i.article_id = s.lead_article_id AND i.allowed = 1) AS has_image
       FROM stories s WHERE s.state = 'visible' AND (s.last_published_at >= ? OR s.heat > 0 OR s.is_breaking = 1 OR s.is_featured = 1)`,
    )
    .all(since) as StoryRow[];
  // CROSS JOIN pins the order stories -> members: without ANALYZE stats SQLite scanned articles first and probed the
  // IN-list per article (quadratic: 7 s per run on 5.7k stories, blocking the event loop every 2 minutes).
  const members = sqlite
    .prepare(
      `SELECT sa.story_id, a.source_id, s.weight, s.kind, a.published_at
       FROM stories st CROSS JOIN story_articles sa ON sa.story_id = st.id
       JOIN articles a ON a.id = sa.article_id JOIN sources s ON s.id = a.source_id
       WHERE st.state = 'visible' AND st.last_published_at >= ? AND a.state = 'visible'`,
    )
    .all(since) as MemberRow[];
  const byStory = new Map<string, MemberRow[]>();
  for (const m of members) {
    const l = byStory.get(m.story_id);
    if (l) l.push(m);
    else byStory.set(m.story_id, [m]);
  }
  const { views, shares } = analyticsCounters(handle, now);

  const upd = sqlite.prepare(
    `UPDATE stories SET heat = ?, heat_updated_at = ?, popularity = ?, is_breaking = ?, breaking_at = ? WHERE id = ?`,
  );
  const featuredPool: FeaturedCandidate[] = [];
  let breakingCount = 0;
  sqlite.transaction(() => {
    for (const s of stories) {
      const ms = byStory.get(s.id) ?? [];
      const firstBySource = new Map<string, SourceReport>();
      for (const m of ms) {
        const t = Date.parse(m.published_at);
        const cur = firstBySource.get(m.source_id);
        if (!cur || t < cur.firstAt)
          firstBySource.set(m.source_id, {
            sourceId: m.source_id,
            weight: m.weight,
            kind: m.kind,
            firstAt: t,
          });
      }
      const reports = [...firstBySource.values()];
      const lastAt = Date.parse(s.last_published_at);
      const heat = computeHeat({ reports, lastAt, now });
      const v = (views.get(s.short_id) ?? 0) + (views.get(s.id) ?? 0) + s.view_count;
      const sh = (shares.get(s.short_id) ?? 0) + (shares.get(s.id) ?? 0);
      const pop = popularityScore({
        views: v,
        shares: sh,
        ageHours: (now - Date.parse(s.first_published_at)) / 3_600_000,
      });

      const det = detectBreaking({
        reports,
        sensitive: s.sensitive_class,
        electionPolitical: s.election_political === 1,
        electionMode: o.electionMode ?? false,
        now,
      });
      // keep an existing breaking flag until it ages out, unless a policy block applies
      const wasFresh =
        s.is_breaking === 1 &&
        s.breaking_at !== null &&
        now - Date.parse(s.breaking_at) <= RANK_PARAMS.BREAKING_MAX_AGE_H * 3_600_000;
      const blocked = det.reason === "blocked-sensitive" || det.reason === "blocked-election";
      const isBreaking = det.breaking || (wasFresh && !blocked);
      const breakingAt = isBreaking ? (s.breaking_at ?? (det.at !== null ? nowIso(det.at) : nowS)) : null;
      if (isBreaking) breakingCount++;
      upd.run(heat, nowS, pop, isBreaking ? 1 : 0, breakingAt, s.id);

      if (now - lastAt <= 36 * 3_600_000) {
        featuredPool.push({
          id: s.id,
          category: s.category,
          leadSourceId: s.lead_source ?? "",
          heat,
          sourceCount: reports.length,
          hasImage: s.has_image === 1,
          sensitive: s.sensitive_class,
          aiBlocked: s.ai_blocked === 1,
          electionPolitical: s.election_political === 1,
          pinned: s.pinned_until !== null && s.pinned_until > nowS,
          lastAt,
        });
      }
    }
    const picked = pickFeatured(featuredPool, now);
    sqlite.prepare("UPDATE stories SET is_featured = 0, featured_rank = NULL WHERE is_featured = 1").run();
    const setF = sqlite.prepare("UPDATE stories SET is_featured = 1, featured_rank = ? WHERE id = ?");
    for (const [i, id] of picked.entries()) setF.run(i + 1, id);
  })();

  return {
    stories: stories.length,
    breaking: breakingCount,
    featured: Math.min(featuredPool.length, RANK_PARAMS.FEATURED_MAX),
    durationMs: Math.round(performance.now() - t0),
  };
}
