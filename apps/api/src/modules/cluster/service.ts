import { foldTr, slugifyTr } from "@ada/shared";
import type Database from "better-sqlite3";
import type { AdaDb } from "../../db";
import { newId, newShortId, nowIso } from "../../db/util";
import { ensureDedupeTables } from "../dedupe/embed";
import { pinApart } from "./pins";
import { districtsOf, placesOf } from "./text";

export interface MemberRow {
  id: string;
  source_id: string;
  source_name: string;
  weight: number;
  title: string;
  excerpt: string;
  category: string;
  region: string;
  lang: string;
  published_at: string;
  sensitive_class: string | null;
  election_political: number;
  has_image: number;
}

const MEMBER_SQL = `
  SELECT a.id, a.source_id, s.name AS source_name, s.weight, a.title, a.excerpt, a.category, a.region, a.lang,
         a.published_at, a.sensitive_class, a.election_political,
         EXISTS (SELECT 1 FROM article_images i WHERE i.article_id = a.id AND i.allowed = 1) AS has_image
  FROM story_articles sa
  JOIN articles a ON a.id = sa.article_id
  JOIN sources s ON s.id = a.source_id
  WHERE sa.story_id = ? AND a.state = 'visible'
  ORDER BY a.published_at ASC, a.id ASC`;

/** Lead article quality: source weight + image + earliness (documented in modules/cluster/README). */
export function leadScore(m: MemberRow, firstAt: number): number {
  const lateDays = Math.max(0, Date.parse(m.published_at) - firstAt) / 86_400_000;
  return m.weight + (m.has_image ? 0.3 : 0) - Math.min(0.2, lateDays * 0.2);
}

/** Highest-priority sensitivity among members (graphic > ... > health); null when none. */
const SENSITIVE_ORDER = [
  "graphic",
  "sexual",
  "minor",
  "self-harm",
  "crime-private",
  "obituary",
  "identity",
  "security",
  "disaster",
  "election",
  "health",
  "crime-public",
];
export function strongestSensitive(classes: (string | null)[]): string | null {
  for (const c of SENSITIVE_ORDER) if (classes.includes(c)) return c;
  return classes.find((c) => c) ?? null;
}

interface TopicRow {
  id: string;
  slug: string;
  name_tr: string;
  aliases: string | null;
}
const topicCache = new WeakMap<Database.Database, { at: number; rows: { id: string; terms: string[] }[] }>();
function topicTerms(sqlite: Database.Database) {
  const hit = topicCache.get(sqlite);
  if (hit && Date.now() - hit.at < 30_000) return hit.rows;
  const rows = (sqlite.prepare("SELECT id, slug, name_tr, aliases FROM topics").all() as TopicRow[]).map(
    (t) => ({
      id: t.id,
      terms: [
        ...new Set([foldTr(t.name_tr), ...((JSON.parse(t.aliases ?? "[]") as string[]) ?? []).map(foldTr)]),
      ].filter((x) => x.length >= 3),
    }),
  );
  topicCache.set(sqlite, { at: Date.now(), rows });
  return rows;
}

/** Recompute every derived field of a story from its visible member articles. */
export function recomputeStory(handle: AdaDb, storyId: string, now = nowIso()): void {
  const { sqlite } = handle;
  const members = sqlite.prepare(MEMBER_SQL).all(storyId) as MemberRow[];
  if (members.length === 0) {
    sqlite
      .prepare("UPDATE stories SET state = 'hidden', updated_at = ? WHERE id = ? AND state = 'visible'")
      .run(now, storyId);
    return;
  }
  const first = members[0] as MemberRow;
  const firstAt = Date.parse(first.published_at);
  const lead = members.reduce(
    (best, m) => (leadScore(m, firstAt) > leadScore(best, firstAt) ? m : best),
    first,
  );

  const vote = (key: "category" | "region"): string => {
    const w = new Map<string, number>();
    for (const m of members) w.set(m[key], (w.get(m[key]) ?? 0) + Math.max(0.1, m.weight));
    return [...w].sort((a, b) => b[1] - a[1] || (a[0] === "kktc" ? -1 : 1))[0]?.[0] ?? lead[key];
  };
  const category = vote("category");
  const region = vote("region");

  const sources = new Set(members.map((m) => m.source_id));
  const last = [first.published_at, ...members.map((m) => m.published_at)].sort().at(-1) as string;
  const row = sqlite.prepare("SELECT neutral_title, slug FROM stories WHERE id = ?").get(storyId) as
    | { neutral_title: string | null; slug: string }
    | undefined;
  const shown = row?.neutral_title ?? lead.title;
  const bodyFold = foldTr(
    `${shown} ${[...new Set(members.map((m) => m.title))].join(" ")} ${lead.excerpt} ${[...new Set(members.map((m) => m.source_name))].join(" ")}`,
  ).slice(0, 4000);

  const allText = members.map((m) => `${m.title} ${m.excerpt}`).join(" ");
  const places = placesOf(members.map((m) => m.title).join(" "));
  const districts = districtsOf(places.size > 0 ? places : placesOf(allText));

  sqlite
    .prepare(
      `UPDATE stories SET category = ?, region = ?, lead_article_id = ?, first_article_id = ?, original_title = ?,
         title_fold = ?, body_fold = ?, article_count = ?, source_count = ?, first_published_at = ?, last_published_at = ?,
         sensitive_class = ?, election_political = ?, districts = ?, updated_at = ? WHERE id = ?`,
    )
    .run(
      category,
      region,
      lead.id,
      first.id,
      lead.title,
      foldTr(shown),
      bodyFold,
      members.length,
      sources.size,
      first.published_at,
      last,
      strongestSensitive(members.map((m) => m.sensitive_class)),
      members.some((m) => m.election_political) ? 1 : 0,
      JSON.stringify(districts),
      now,
      storyId,
    );

  const setRole = sqlite.prepare("UPDATE story_articles SET role = ? WHERE story_id = ? AND article_id = ?");
  for (const m of members)
    setRole.run(m.id === first.id ? "first" : m.id === lead.id ? "lead" : "member", storyId, m.id);

  // rule-based topics (manual/ai rows are left alone)
  const haystack = ` ${foldTr(allText).replace(/[^a-z0-9]+/g, " ")} `;
  const titleHay = ` ${foldTr(members.map((m) => m.title).join(" ")).replace(/[^a-z0-9]+/g, " ")} `;
  const matched = new Map<string, number>();
  for (const t of topicTerms(sqlite)) {
    let score = 0;
    for (const term of t.terms) {
      const needle = ` ${term.replace(/[^a-z0-9]+/g, " ").trim()}`;
      if (haystack.includes(needle)) score += titleHay.includes(needle) ? 1 : 0.5;
    }
    if (score > 0) matched.set(t.id, Math.min(1, score));
  }
  sqlite.prepare("DELETE FROM story_topics WHERE story_id = ? AND origin = 'rule'").run(storyId);
  const ins = sqlite.prepare(
    "INSERT OR IGNORE INTO story_topics (story_id, topic_id, score, origin) VALUES (?, ?, ?, 'rule')",
  );
  for (const [topicId, score] of matched) ins.run(storyId, topicId, score);
}

/** Create a story holding a single article and return its id. */
export function createStoryFor(handle: AdaDb, articleId: string, now = nowIso()): string {
  const { sqlite } = handle;
  const a = sqlite
    .prepare("SELECT id, title, category, region, published_at FROM articles WHERE id = ?")
    .get(articleId) as
    | { id: string; title: string; category: string; region: string; published_at: string }
    | undefined;
  if (!a) throw new Error(`article ${articleId} not found`);
  const id = newId();
  let shortId = newShortId();
  while (sqlite.prepare("SELECT 1 FROM stories WHERE short_id = ?").get(shortId)) shortId = newShortId();
  sqlite
    .prepare(
      `INSERT INTO stories (id, short_id, slug, category, region, lead_article_id, first_article_id, original_title, title_fold,
         first_published_at, last_published_at, state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'visible', ?, ?)`,
    )
    .run(
      id,
      shortId,
      slugifyTr(a.title) || "haber",
      a.category,
      a.region,
      a.id,
      a.id,
      a.title,
      foldTr(a.title),
      a.published_at,
      a.published_at,
      now,
      now,
    );
  attachArticle(handle, id, articleId, null, now);
  return id;
}

export function attachArticle(
  handle: AdaDb,
  storyId: string,
  articleId: string,
  similarity: number | null,
  now = nowIso(),
): void {
  const { sqlite } = handle;
  sqlite.prepare("DELETE FROM story_articles WHERE article_id = ? AND story_id <> ?").run(articleId, storyId);
  sqlite
    .prepare(
      "INSERT OR REPLACE INTO story_articles (story_id, article_id, role, similarity, added_at) VALUES (?, ?, 'member', ?, ?)",
    )
    .run(storyId, articleId, similarity, now);
  sqlite
    .prepare("UPDATE articles SET story_id = ?, updated_at = ? WHERE id = ?")
    .run(storyId, now, articleId);
}

export interface MergeAudit {
  /** who merged: the clustering engine (bridge), the story pass, the LLM judge, or a person (default) */
  kind?: "engine" | "pass" | "judge" | "admin";
  p?: number | null;
  reason?: string | null;
  actor?: string | null;
}

/** Were both stories pushed (auto campaign sent) before they were folded together? Recorded in the audit row. */
function bothPushed(sqlite: Database.Database, a: string, b: string): boolean {
  try {
    const row = sqlite
      .prepare(
        `SELECT count(DISTINCT story_id) AS n FROM push_campaigns WHERE story_id IN (?, ?) AND kind = 'auto' AND state = 'sent'`,
      )
      .get(a, b) as { n: number };
    return row.n >= 2;
  } catch {
    return false;
  }
}

/**
 * Merge `dropId` into `keepId` (admin tool / bridging articles / story pass). Returns the surviving story id.
 * Reversible: an audit row (`story_merges`) keeps the absorbed article ids, `undoMerge` restores the story. The absorbed
 * story keeps its row (state `merged`, `merged_into`) so its URL answers a permanent redirect to the survivor; stories
 * that were already folded into the absorbed one are re-pointed to the survivor (no redirect chains).
 */
export function mergeStories(handle: AdaDb, keepId: string, dropId: string, audit: MergeAudit = {}): string {
  if (keepId === dropId) return keepId;
  const { sqlite } = handle;
  ensureDedupeTables(sqlite);
  const now = nowIso();
  sqlite.transaction(() => {
    const ids = sqlite
      .prepare("SELECT article_id, similarity FROM story_articles WHERE story_id = ?")
      .all(dropId) as {
      article_id: string;
      similarity: number | null;
    }[];
    for (const r of ids) attachArticle(handle, keepId, r.article_id, r.similarity, now);
    sqlite.prepare("DELETE FROM story_articles WHERE story_id = ?").run(dropId);
    sqlite
      .prepare("UPDATE stories SET state = 'merged', merged_into = ?, updated_at = ? WHERE id = ?")
      .run(keepId, now, dropId);
    sqlite
      .prepare("UPDATE stories SET merged_into = ?, updated_at = ? WHERE merged_into = ? AND id <> ?")
      .run(keepId, now, dropId, keepId);
    sqlite
      .prepare(
        `INSERT INTO story_merges (kept_id, dropped_id, kind, p, reason, article_ids, pushed_both, actor, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        keepId,
        dropId,
        audit.kind ?? "admin",
        audit.p ?? null,
        audit.reason ?? null,
        JSON.stringify(ids.map((r) => r.article_id)),
        bothPushed(sqlite, keepId, dropId) ? 1 : 0,
        audit.actor ?? null,
        now,
      );
    recomputeStory(handle, keepId, now);
  })();
  return keepId;
}

export interface UndoResult {
  restored: string;
  from: string;
  articles: number;
}

/**
 * Undo the latest not-yet-undone merge of `droppedId`: the absorbed story becomes visible again with its own articles,
 * both sides are recomputed and pinned apart (so neither the engine nor the story pass folds them again).
 * Throws when the survivor was itself merged away since (undo that merge first) or no merge is recorded.
 */
export function undoMerge(handle: AdaDb, droppedId: string): UndoResult {
  const { sqlite } = handle;
  ensureDedupeTables(sqlite);
  const row = sqlite
    .prepare(
      "SELECT id, kept_id, article_ids FROM story_merges WHERE dropped_id = ? AND undone_at IS NULL ORDER BY id DESC LIMIT 1",
    )
    .get(droppedId) as { id: number; kept_id: string; article_ids: string } | undefined;
  if (!row) throw new Error(`no recorded merge to undo for story ${droppedId}`);
  const kept = sqlite.prepare("SELECT state FROM stories WHERE id = ?").get(row.kept_id) as
    | { state: string }
    | undefined;
  if (!kept || kept.state === "merged")
    throw new Error("the surviving story was merged again; undo that merge first");
  const now = nowIso();
  const moved = JSON.parse(row.article_ids) as string[];
  sqlite.transaction(() => {
    const keptIds = (
      sqlite.prepare("SELECT article_id FROM story_articles WHERE story_id = ?").all(row.kept_id) as {
        article_id: string;
      }[]
    )
      .map((r) => r.article_id)
      .filter((id) => !moved.includes(id));
    sqlite
      .prepare("UPDATE stories SET state = 'visible', merged_into = NULL, updated_at = ? WHERE id = ?")
      .run(now, droppedId);
    for (const id of moved) attachArticle(handle, droppedId, id, null, now);
    // stories that were re-pointed to the survivor while it absorbed `droppedId` keep their own redirects untouched
    for (const id of moved) pinApart(sqlite, id, keptIds, now);
    sqlite.prepare("UPDATE story_merges SET undone_at = ? WHERE id = ?").run(now, row.id);
    recomputeStory(handle, droppedId, now);
    recomputeStory(handle, row.kept_id, now);
  })();
  return { restored: droppedId, from: row.kept_id, articles: moved.length };
}

/** Detach an article into a story of its own (wrong cluster). Returns the new story id (or the old one when alone). */
export function splitArticle(handle: AdaDb, articleId: string): string {
  const { sqlite } = handle;
  const now = nowIso();
  const cur = sqlite.prepare("SELECT story_id FROM articles WHERE id = ?").get(articleId) as
    | { story_id: string | null }
    | undefined;
  if (!cur?.story_id) throw new Error(`article ${articleId} is not in a story`);
  const count = (
    sqlite.prepare("SELECT count(*) AS n FROM story_articles WHERE story_id = ?").get(cur.story_id) as {
      n: number;
    }
  ).n;
  if (count <= 1) return cur.story_id;
  return sqlite.transaction(() => {
    // pin the article apart from its former story mates so the engine never folds it back (admin split is final)
    const mates = (
      sqlite
        .prepare("SELECT article_id FROM story_articles WHERE story_id = ? AND article_id <> ?")
        .all(cur.story_id, articleId) as {
        article_id: string;
      }[]
    ).map((r) => r.article_id);
    pinApart(sqlite, articleId, mates, now);
    sqlite
      .prepare("DELETE FROM story_articles WHERE story_id = ? AND article_id = ?")
      .run(cur.story_id, articleId);
    const newStory = createStoryFor(handle, articleId, now);
    recomputeStory(handle, newStory, now);
    recomputeStory(handle, cur.story_id as string, now);
    return newStory;
  })();
}
