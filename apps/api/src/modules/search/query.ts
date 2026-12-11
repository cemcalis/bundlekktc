import {
  DISTRICTS,
  districtPath,
  foldTr,
  type SearchResponse,
  sourcePath,
  storyPath,
  topicPath,
} from "@ada/shared";
import { buildMatchQuery } from "../../db/fts";
import { listAuthors } from "../engage/authors";
import type { FeedEnv } from "../feed/ctx";
import { decodeCursor, encodeCursor } from "../feed/cursor";
import {
  ARTICLE_LIST_SQL,
  type ArticleListRow,
  buildArticleCards,
  buildStoryCards,
  publicSource,
  SOURCE_SELECT,
  type SourceRow,
  STORY_COLS,
  type StoryRow,
  since7,
} from "../feed/mapper";
import { districtFamily, muteConditions } from "../feed/queries";
import { dedupeStoryRows } from "../feed/seen";

/** Ranking constants (documented in docs/progress/cluster-feed.md). */
export const SEARCH_PARAMS = {
  candidateLimit: 200,
  wRelevance: 0.6,
  wRecency: 0.25,
  wSource: 0.1,
  wHeat: 0.05,
  /** recency half-life style decay in hours (exp(-age/tau)) */
  recencyTauHours: 96,
} as const;

export interface SearchFilters {
  region?: string;
  category?: string;
  district?: string;
  /** source id */
  source?: string;
  /** inclusive ISO bounds on publish time */
  from?: string;
  to?: string;
}

/** Tokens that will be searched (folded); empty when nothing searchable remains. */
export const searchTokens = (q: string): string[] => foldTr(q).match(/[\p{L}\p{N}]+/gu) ?? [];

function filterSql(env: FeedEnv, f: SearchFilters, alias: "s" | "a", where: string[], params: unknown[]) {
  where.push(`${alias}.state = 'visible'`);
  if (f.region) {
    where.push(`${alias}.region = ?`);
    params.push(f.region);
  }
  if (f.category) {
    where.push(`${alias}.category = ?`);
    params.push(f.category);
  }
  const ph = (n: number) => new Array(n).fill("?").join(",");
  if (alias === "s") {
    if (f.district) {
      const fam = districtFamily(f.district);
      where.push(`EXISTS (SELECT 1 FROM json_each(s.districts) j WHERE j.value IN (${ph(fam.length)}))`);
      params.push(...fam);
    }
    if (f.source) {
      where.push(
        "EXISTS (SELECT 1 FROM story_articles sa JOIN articles x ON x.id = sa.article_id WHERE sa.story_id = s.id AND x.source_id = ? AND x.state = 'visible')",
      );
      params.push(f.source);
    }
    if (f.from) {
      where.push("s.last_published_at >= ?");
      params.push(f.from);
    }
    if (f.to) {
      where.push("s.first_published_at <= ?");
      params.push(f.to);
    }
    muteConditions(env, where, params);
  } else {
    if (f.source) {
      where.push("a.source_id = ?");
      params.push(f.source);
    }
    if (f.from) {
      where.push("a.published_at >= ?");
      params.push(f.from);
    }
    if (f.to) {
      where.push("a.published_at <= ?");
      params.push(f.to);
    }
    const mutedSources = (env.profile?.mutes ?? []).filter((m) => m.kind === "source").map((m) => m.ref);
    if (mutedSources.length) {
      where.push(`a.source_id NOT IN (${ph(mutedSources.length)})`);
      params.push(...mutedSources);
    }
    const mutedCats = (env.profile?.mutes ?? []).filter((m) => m.kind === "category").map((m) => m.ref);
    if (mutedCats.length) {
      where.push(`a.category NOT IN (${ph(mutedCats.length)})`);
      params.push(...mutedCats);
    }
  }
}

interface Cand {
  id: string;
  rel: number;
  at: string;
  weight: number;
  heat: number;
}

/** score = wRel*rel/maxRel + wRecency*exp(-age/tau) + wSource*weight + wHeat*heat/100 */
export function scoreCandidates(cands: Cand[], now: number): Cand[] {
  const P = SEARCH_PARAMS;
  const maxRel = Math.max(1e-9, ...cands.map((c) => c.rel));
  const scored = cands.map((c) => {
    const ageH = Math.max(0, (now - Date.parse(c.at)) / 3_600_000);
    const score =
      P.wRelevance * (c.rel / maxRel) +
      P.wRecency * Math.exp(-ageH / P.recencyTauHours) +
      P.wSource * c.weight +
      P.wHeat * (c.heat / 100);
    return { c, score };
  });
  scored.sort((x, y) => y.score - x.score || (x.c.id < y.c.id ? 1 : -1));
  return scored.map((x) => x.c);
}

export function searchStories(
  env: FeedEnv,
  q: string,
  f: SearchFilters,
  page: { cursor?: string; limit: number },
) {
  const match = buildMatchQuery(q);
  const cur = decodeCursor(page.cursor);
  const offset = cur && "o" in cur ? cur.o : 0;
  if (!match) return { rows: [] as StoryRow[], nextCursor: null as string | null };
  const where: string[] = [];
  const params: unknown[] = [];
  filterSql(env, f, "s", where, params);
  const cands = (
    env.sqlite
      .prepare(
        `SELECT s.id AS id, -bm25(stories_fts, 5.0, 1.0) AS rel, s.last_published_at AS at, s.heat AS heat,
                MIN(1.0, s.source_count / 5.0) AS weight
         FROM stories_fts JOIN stories s ON s.rowid = stories_fts.rowid
         WHERE stories_fts MATCH ? AND ${where.join(" AND ")}
         ORDER BY rel DESC LIMIT ${SEARCH_PARAMS.candidateLimit}`,
      )
      .all(match, ...params) as Cand[]
  ).filter((c) => Number.isFinite(c.rel));
  const ordered = scoreCandidates(cands, env.now);
  const slice = ordered.slice(offset, offset + page.limit);
  const nextCursor = offset + page.limit < ordered.length ? encodeCursor({ o: offset + page.limit }) : null;
  if (slice.length === 0) return { rows: [], nextCursor: null };
  const ids = slice.map((c) => c.id);
  const byId = new Map(
    (
      env.sqlite
        .prepare(`SELECT ${STORY_COLS} FROM stories s WHERE s.id IN (${ids.map(() => "?").join(",")})`)
        .all(...ids) as StoryRow[]
    ).map((r) => [r.id, r]),
  );
  return { rows: ids.map((id) => byId.get(id)).filter((r): r is StoryRow => !!r), nextCursor };
}

export function searchArticles(
  env: FeedEnv,
  q: string,
  f: SearchFilters,
  page: { cursor?: string; limit: number },
) {
  const match = buildMatchQuery(q);
  const cur = decodeCursor(page.cursor);
  const offset = cur && "o" in cur ? cur.o : 0;
  if (!match) return { rows: [] as ArticleListRow[], nextCursor: null as string | null };
  const where: string[] = [];
  const params: unknown[] = [];
  filterSql(env, f, "a", where, params);
  const cands = env.sqlite
    .prepare(
      `SELECT a.id AS id, -bm25(articles_fts, 5.0, 1.0) AS rel, a.published_at AS at, 0 AS heat, src.weight AS weight
       FROM articles_fts JOIN articles a ON a.rowid = articles_fts.rowid JOIN sources src ON src.id = a.source_id
       WHERE articles_fts MATCH ? AND src.status NOT IN ('taken_down','blocked') AND ${where.join(" AND ")}
       ORDER BY rel DESC LIMIT ${SEARCH_PARAMS.candidateLimit}`,
    )
    .all(match, ...params) as Cand[];
  const ordered = scoreCandidates(cands, env.now);
  const slice = ordered.slice(offset, offset + page.limit);
  const nextCursor = offset + page.limit < ordered.length ? encodeCursor({ o: offset + page.limit }) : null;
  if (slice.length === 0) return { rows: [], nextCursor: null };
  const ids = slice.map((c) => c.id);
  const byId = new Map(
    (
      env.sqlite
        .prepare(`${ARTICLE_LIST_SQL} WHERE a.id IN (${ids.map(() => "?").join(",")})`)
        .all(...ids) as ArticleListRow[]
    ).map((r) => [r.id, r]),
  );
  return { rows: ids.map((id) => byId.get(id)).filter((r): r is ArticleListRow => !!r), nextCursor };
}

/** Folded prefix match: every query token must prefix some token of the haystack. */
export function tokenPrefixMatch(queryTokens: string[], haystack: string): boolean {
  if (queryTokens.length === 0) return false;
  const hay = foldTr(haystack).match(/[\p{L}\p{N}]+/gu) ?? [];
  return queryTokens.every((qt) => hay.some((h) => h.startsWith(qt)));
}

export function searchSources(env: FeedEnv, q: string, f: SearchFilters, limit = 5) {
  const tokens = searchTokens(q);
  if (tokens.length === 0) return [];
  const rows = env.sqlite
    .prepare(
      `${SOURCE_SELECT} WHERE enabled = 1 AND status NOT IN ('taken_down','blocked') ${f.region ? "AND region = ?" : ""} ORDER BY weight DESC`,
    )
    .all(since7(env), ...(f.region ? [f.region] : [])) as (SourceRow & { n7: number })[];
  return rows
    .filter((s) => tokenPrefixMatch(tokens, `${s.name} ${s.short_name}`))
    .slice(0, limit)
    .map((s) => publicSource(env, s));
}

interface TopicRow {
  slug: string;
  kind: "place" | "theme" | "org" | "person";
  name_tr: string;
  name_en: string;
  district_id: string | null;
  aliases: string | null;
  n7: number;
}

export function searchTopics(env: FeedEnv, q: string, limit = 5) {
  const tokens = searchTokens(q);
  if (tokens.length === 0) return [];
  const rows = env.sqlite
    .prepare(
      `SELECT t.slug, t.kind, t.name_tr, t.name_en, t.district_id, t.aliases,
         (SELECT count(*) FROM story_topics st JOIN stories s ON s.id = st.story_id WHERE st.topic_id = t.id AND s.state = 'visible' AND s.last_published_at >= ?) AS n7
       FROM topics t`,
    )
    .all(since7(env)) as TopicRow[];
  return rows
    .filter((t) =>
      tokenPrefixMatch(
        tokens,
        `${t.name_tr} ${t.name_en} ${(JSON.parse(t.aliases ?? "[]") as string[]).join(" ")}`,
      ),
    )
    .sort((a, b) => b.n7 - a.n7)
    .slice(0, limit)
    .map((t) => ({
      slug: t.slug,
      kind: t.kind,
      name: env.locale === "tr" ? t.name_tr : t.name_en,
      path: topicPath(t.slug),
      nameEn: t.name_en,
      storyCount7d: t.n7,
      districtId: t.district_id,
    }));
}

export function buildSearch(
  env: FeedEnv,
  q: {
    q: string;
    type: "all" | "stories" | "articles" | "sources" | "topics" | "authors";
    limit: number;
    cursor?: string;
  },
  f: SearchFilters,
): SearchResponse {
  const out: SearchResponse = {
    q: q.q,
    stories: [],
    articles: [],
    sources: [],
    topics: [],
    authors: [],
    nextCursor: null,
    total: null,
  };
  const all = q.type === "all";
  if (all || q.type === "stories") {
    const r = searchStories(env, q.q, f, { cursor: q.cursor, limit: q.limit });
    out.stories = buildStoryCards(env, dedupeStoryRows(env, r.rows)); // dedupe: one story once, near-duplicates swallowed
    if (q.type === "stories") out.nextCursor = r.nextCursor;
  }
  if (all || q.type === "articles") {
    const r = searchArticles(env, q.q, f, {
      cursor: all ? undefined : q.cursor,
      limit: all ? Math.min(q.limit, 6) : q.limit,
    });
    out.articles = buildArticleCards(env, r.rows);
    if (q.type === "articles") out.nextCursor = r.nextCursor;
  }
  if (all || q.type === "sources") out.sources = searchSources(env, q.q, f) as SearchResponse["sources"];
  if (all || q.type === "topics") out.topics = searchTopics(env, q.q);
  if (all || q.type === "authors") out.authors = listAuthors(env.sqlite, q.q, 5);
  return out;
}

export interface Suggestion {
  kind: "query" | "source" | "topic" | "district" | "story" | "author";
  text: string;
  path: string | null;
}

/** Trending/recent queries from analytics_daily (metric 'search_query'); empty when analytics has no data. */
export function trendingQueries(env: FeedEnv, limit = 10, days = 3): string[] {
  try {
    const since = new Date(env.now - days * 86_400_000).toISOString().slice(0, 10);
    return (
      env.sqlite
        .prepare(
          `SELECT dim_value AS q FROM analytics_daily WHERE metric = 'search_query' AND day >= ? AND dim_value != ''
           GROUP BY dim_value ORDER BY SUM(count) DESC LIMIT ?`,
        )
        .all(since, limit) as { q: string }[]
    ).map((r) => r.q);
  } catch {
    return [];
  }
}

export function suggest(env: FeedEnv, q: string, limit: number): Suggestion[] {
  const tokens = searchTokens(q);
  if (tokens.length === 0) return [];
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  const push = (s: Suggestion) => {
    const k = `${s.kind}:${foldTr(s.text)}`;
    if (!seen.has(k) && out.length < limit) {
      seen.add(k);
      out.push(s);
    }
  };
  for (const d of DISTRICTS)
    if (tokenPrefixMatch(tokens, `${d.tr} ${d.en}`))
      push({ kind: "district", text: env.locale === "tr" ? d.tr : d.en, path: districtPath(d.id) });
  for (const t of searchTopics(env, q, 4)) push({ kind: "topic", text: t.name, path: t.path });
  for (const s of searchSources(env, q, {}, 3))
    push({ kind: "source", text: s.name, path: sourcePath(s.id) });
  for (const a of listAuthors(env.sqlite, q, 2)) push({ kind: "author", text: a.name, path: a.path });
  for (const t of trendingQueries(env, 30))
    if (tokenPrefixMatch(tokens, t)) push({ kind: "query", text: t, path: null });
  const match = buildMatchQuery(q);
  if (match && out.length < limit) {
    const rows = env.sqlite
      .prepare(
        `SELECT s.slug, s.short_id, COALESCE(s.neutral_title, s.original_title) AS title
         FROM stories_fts JOIN stories s ON s.rowid = stories_fts.rowid
         WHERE stories_fts MATCH ? AND s.state = 'visible' ORDER BY s.last_published_at DESC LIMIT ?`,
      )
      .all(`title_fold : ${match}`, limit) as { slug: string; short_id: string; title: string }[];
    for (const r of rows) push({ kind: "story", text: r.title, path: storyPath(r.slug, r.short_id) });
  }
  return out;
}
