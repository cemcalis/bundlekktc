import { DISTRICTS, type StoryCard } from "@ada/shared";
import { NEVER_BREAKING } from "../rank/scoring";
import type { FeedEnv } from "./ctx";
import { type Cursor, decodeCursor, encodeCursor } from "./cursor";
import { placeholders, STORY_COLS, type StoryRow } from "./mapper";
import { getSnapshot, StorySeen } from "./seen";

export interface ListScope {
  region?: string;
  /** district id; towns roll up to the parent district's stories and vice versa */
  district?: string;
  category?: string;
  topicSlug?: string;
  sourceId?: string;
  breaking?: boolean;
  featured?: boolean;
  sort?: "latest" | "popular";
  /** popular lists only look this far back (ms) */
  windowMs?: number;
  excludeIds?: string[];
}

export interface StoryPageResult {
  rows: StoryRow[];
  nextCursor: string | null;
  badCursor: boolean;
}

/** District ids that count as "in" this district: itself plus towns whose parent it is (or just itself for a town). */
export function districtFamily(id: string): string[] {
  const d = DISTRICTS.find((x) => x.id === id);
  if (!d) return [id];
  return d.kind === "district" ? DISTRICTS.filter((x) => x.parent === id).map((x) => x.id) : [id];
}

/** Mutes of the device as SQL conditions on alias `s`. */
export function muteConditions(env: FeedEnv, where: string[], params: unknown[]): void {
  const mutes = env.profile?.mutes ?? [];
  const by = (k: string) => mutes.filter((m) => m.kind === k).map((m) => m.ref);
  const cats = by("category");
  if (cats.length) {
    where.push(`s.category NOT IN (${placeholders(cats.length)})`);
    params.push(...cats);
  }
  const srcs = by("source");
  if (srcs.length) {
    where.push(
      `EXISTS (SELECT 1 FROM story_articles sa JOIN articles a ON a.id = sa.article_id
               WHERE sa.story_id = s.id AND a.state = 'visible' AND a.source_id NOT IN (${placeholders(srcs.length)}))`,
    );
    params.push(...srcs);
  }
  const authors = by("author");
  if (authors.length) {
    where.push(
      `EXISTS (SELECT 1 FROM story_articles sa JOIN articles a ON a.id = sa.article_id
               WHERE sa.story_id = s.id AND a.state = 'visible' AND (a.author_key IS NULL OR a.author_key NOT IN (${placeholders(authors.length)})))`,
    );
    params.push(...authors);
  }
  const topics = by("topic");
  if (topics.length) {
    where.push(
      `NOT EXISTS (SELECT 1 FROM story_topics st JOIN topics t ON t.id = st.topic_id WHERE st.story_id = s.id AND t.slug IN (${placeholders(topics.length)}))`,
    );
    params.push(...topics);
  }
  const dis = by("district");
  if (dis.length) {
    where.push(
      `NOT EXISTS (SELECT 1 FROM json_each(s.districts) j WHERE j.value IN (${placeholders(dis.length)}))`,
    );
    params.push(...dis);
  }
}

export interface ListOptions {
  /** Shared across every shelf of one response; created from the cursor snapshot when omitted. */
  seen?: StorySeen;
  /** Do not mint a continuation snapshot (home shelves that have no "more"). */
  noSession?: boolean;
}

/**
 * One page of stories. Nothing already shown in this session (cursor snapshot or shared `seen`) is returned again, and
 * a story that is the same story as one already shown is swallowed (feed/seen.ts). Score-ordered lists
 * (popular / breaking / featured) page by exclusion, not by offset, so rank changes between requests cannot repeat items.
 */
export function listStories(
  env: FeedEnv,
  scope: ListScope,
  page: { cursor?: string; limit: number },
  opts: ListOptions = {},
): StoryPageResult {
  const cursor: Cursor | null = decodeCursor(page.cursor);
  if (page.cursor && !cursor) return { rows: [], nextCursor: null, badCursor: true };
  const snap = getSnapshot(cursor?.k);
  const seen = opts.seen ?? new StorySeen(env, { served: snap ?? [] });
  if (opts.seen && snap) for (const id of snap) opts.seen.markServed(id);
  const where = ["s.state = 'visible'"];
  const params: unknown[] = [];
  if (scope.region) {
    where.push("s.region = ?");
    params.push(scope.region);
  }
  if (scope.category) {
    where.push("s.category = ?");
    params.push(scope.category);
  }
  if (scope.district) {
    const fam = districtFamily(scope.district);
    where.push(
      `EXISTS (SELECT 1 FROM json_each(s.districts) j WHERE j.value IN (${placeholders(fam.length)}))`,
    );
    params.push(...fam);
  }
  if (scope.topicSlug) {
    where.push(
      "EXISTS (SELECT 1 FROM story_topics st JOIN topics t ON t.id = st.topic_id WHERE st.story_id = s.id AND t.slug = ?)",
    );
    params.push(scope.topicSlug);
  }
  if (scope.sourceId) {
    where.push(
      "EXISTS (SELECT 1 FROM story_articles sa JOIN articles a ON a.id = sa.article_id WHERE sa.story_id = s.id AND a.source_id = ? AND a.state = 'visible')",
    );
    params.push(scope.sourceId);
  }
  if (scope.breaking) {
    where.push("s.is_breaking = 1 AND s.breaking_at >= ?");
    params.push(new Date(env.now - 12 * 3_600_000).toISOString());
    const never = [...NEVER_BREAKING];
    where.push(`(s.sensitive_class IS NULL OR s.sensitive_class NOT IN (${placeholders(never.length)}))`);
    params.push(...never);
    if (env.config.ADA_ELECTION_MODE) where.push("s.election_political = 0");
  }
  if (scope.featured) where.push("s.is_featured = 1");
  if (scope.excludeIds?.length) {
    where.push(`s.id NOT IN (${placeholders(scope.excludeIds.length)})`);
    params.push(...scope.excludeIds);
  }
  if (scope.sort === "popular") {
    where.push("s.last_published_at >= ?");
    params.push(new Date(env.now - (scope.windowMs ?? 72 * 3_600_000)).toISOString());
  }
  muteConditions(env, where, params);

  let order: string;
  if (scope.breaking) order = "s.breaking_at DESC, s.id DESC";
  else if (scope.featured) order = "s.featured_rank ASC, s.id ASC";
  else if (scope.sort === "popular") order = "(s.popularity * 12 + s.heat * 0.4) DESC, s.id DESC";
  else order = "s.last_published_at DESC, s.id DESC";

  const keyset = !scope.breaking && !scope.featured && scope.sort !== "popular";
  // without a live snapshot an offset cursor still pages (old behaviour); with one, exclusion makes the offset 0
  const offset = !keyset && cursor && "o" in cursor && !snap ? cursor.o : 0;
  let after: { t: string; i: string } | null =
    cursor && keyset && "t" in cursor ? { t: cursor.t, i: cursor.i } : null;

  const out: StoryRow[] = [];
  let lastConsumed: StoryRow | undefined;
  let exhausted = false;
  for (let round = 0; round < 4 && out.length < page.limit && !exhausted; round++) {
    const w = [...where];
    const p = [...params];
    const ex = seen.excludedIds();
    if (ex.length) {
      w.push(`s.id NOT IN (${placeholders(ex.length)})`);
      p.push(...ex);
    }
    if (after) {
      w.push("(s.last_published_at < ? OR (s.last_published_at = ? AND s.id < ?))");
      p.push(after.t, after.t, after.i);
    }
    const fetchN = (page.limit - out.length) * 2 + 4;
    const rows = env.sqlite
      .prepare(
        `SELECT ${STORY_COLS} FROM stories s WHERE ${w.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`,
      )
      .all(...p, fetchN, offset) as StoryRow[];
    if (rows.length < fetchN) exhausted = true;
    for (const r of rows) {
      lastConsumed = r;
      if (seen.accept(r)) out.push(r);
      if (out.length >= page.limit) break;
    }
    const last = rows[rows.length - 1];
    if (keyset && last) after = { t: last.last_published_at, i: last.id };
  }

  // is there anything after this page? one probe, same filters
  let more = false;
  if (out.length >= page.limit && lastConsumed) {
    const w = [...where];
    const p = [...params];
    const ex = seen.excludedIds();
    if (ex.length) {
      w.push(`s.id NOT IN (${placeholders(ex.length)})`);
      p.push(...ex);
    }
    if (keyset) {
      w.push("(s.last_published_at < ? OR (s.last_published_at = ? AND s.id < ?))");
      p.push(lastConsumed.last_published_at, lastConsumed.last_published_at, lastConsumed.id);
    }
    more =
      env.sqlite
        .prepare(`SELECT 1 FROM stories s WHERE ${w.join(" AND ")} LIMIT 1 OFFSET ?`)
        .get(...p, offset) !== undefined;
  }
  let nextCursor: string | null = null;
  if (more && lastConsumed && !opts.noSession) {
    const k = seen.snapshot();
    nextCursor = keyset
      ? encodeCursor({ t: lastConsumed.last_published_at, i: lastConsumed.id, k })
      : seen.size >= 280
        ? null
        : encodeCursor({ o: offset + out.length, k });
  }
  return { rows: out, nextCursor, badCursor: false };
}

/** Follow-based reasons for cards ("neden gördüm"): only labels that are true for the current device. */
export function followReasons(env: FeedEnv, rows: StoryRow[]): Map<string, StoryCard["reason"]> {
  const out = new Map<string, StoryCard["reason"]>();
  const p = env.profile;
  if (!p || p.follows.length === 0 || rows.length === 0) return out;
  const fSrc = new Set(p.follows.filter((f) => f.kind === "source").map((f) => f.ref));
  const fTopic = new Set(p.follows.filter((f) => f.kind === "topic").map((f) => f.ref));
  const fDist = new Set(p.follows.filter((f) => f.kind === "district").map((f) => f.ref));
  const ids = rows.map((r) => r.id);
  const srcRows = env.sqlite
    .prepare(
      `SELECT sa.story_id, s.id, s.name FROM story_articles sa JOIN articles a ON a.id = sa.article_id JOIN sources s ON s.id = a.source_id
       WHERE sa.story_id IN (${placeholders(ids.length)}) GROUP BY sa.story_id, s.id`,
    )
    .all(...ids) as { story_id: string; id: string; name: string }[];
  const topicRows = env.sqlite
    .prepare(
      `SELECT st.story_id, t.slug, t.name_tr, t.name_en FROM story_topics st JOIN topics t ON t.id = st.topic_id WHERE st.story_id IN (${placeholders(ids.length)})`,
    )
    .all(...ids) as { story_id: string; slug: string; name_tr: string; name_en: string }[];
  for (const r of rows) {
    const src = srcRows.find((x) => x.story_id === r.id && fSrc.has(x.id));
    if (src) {
      out.set(r.id, {
        kind: "follow-source",
        label: env.t("feed.reason.followSource", { name: src.name }),
        ref: src.id,
      });
      continue;
    }
    const tp = topicRows.find((x) => x.story_id === r.id && fTopic.has(x.slug));
    if (tp) {
      out.set(r.id, {
        kind: "follow-topic",
        label: env.t("feed.reason.followTopic", { name: env.locale === "tr" ? tp.name_tr : tp.name_en }),
        ref: tp.slug,
      });
      continue;
    }
    const dist = (r.districts ? (JSON.parse(r.districts) as string[]) : []).find((d) => fDist.has(d));
    if (dist) {
      const d = DISTRICTS.find((x) => x.id === dist);
      out.set(r.id, {
        kind: "follow-district",
        label: env.t("feed.reason.followDistrict", { name: d ? (env.locale === "tr" ? d.tr : d.en) : dist }),
        ref: dist,
      });
    }
  }
  return out;
}
