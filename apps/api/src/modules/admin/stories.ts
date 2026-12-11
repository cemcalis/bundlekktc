import { foldTr } from "@ada/shared";
import { nowIso } from "../../db/util";
import { errors } from "../../lib/errors";
import { revertAi } from "../ai/reports";
import { mergeStories, recomputeStory, splitArticle } from "../cluster/service";
import { refreshRanks } from "../rank/job";
import { isElectionMode, logModeration } from "./settings";
import type { AdminDeps } from "./types";

export interface StoryRow {
  id: string;
  short_id: string;
  slug: string;
  category: string;
  region: string;
  original_title: string;
  neutral_title: string | null;
  article_count: number;
  source_count: number;
  first_published_at: string;
  last_published_at: string;
  heat: number;
  is_breaking: number;
  is_featured: number;
  featured_rank: number | null;
  pinned_until: string | null;
  sensitive_class: string | null;
  election_political: number;
  ai_blocked: number;
  state: string;
  merged_into: string | null;
  indexable: number;
}

const STORY_COLS = `id, short_id, slug, category, region, original_title, neutral_title, article_count, source_count,
  first_published_at, last_published_at, heat, is_breaking, is_featured, featured_rank, pinned_until, sensitive_class,
  election_political, ai_blocked, state, merged_into, indexable`;

export const toStoryDto = (r: StoryRow) => ({
  id: r.id,
  shortId: r.short_id,
  slug: r.slug,
  category: r.category,
  region: r.region,
  originalTitle: r.original_title,
  neutralTitle: r.neutral_title,
  articleCount: r.article_count,
  sourceCount: r.source_count,
  firstPublishedAt: r.first_published_at,
  lastPublishedAt: r.last_published_at,
  heat: r.heat,
  isBreaking: !!r.is_breaking,
  isFeatured: !!r.is_featured,
  featuredRank: r.featured_rank,
  pinnedUntil: r.pinned_until,
  sensitiveClass: r.sensitive_class,
  electionPolitical: !!r.election_political,
  aiBlocked: !!r.ai_blocked,
  state: r.state,
  mergedInto: r.merged_into,
  indexable: !!r.indexable,
});

export function getStoryRow(deps: AdminDeps, ref: string): StoryRow {
  const r = deps.db.sqlite
    .prepare(`SELECT ${STORY_COLS} FROM stories WHERE id = ? OR short_id = ?`)
    .get(ref, ref) as StoryRow | undefined;
  if (!r) throw errors.notFound(`story not found: ${ref}`);
  return r;
}

const enc = (lastPublishedAt: string, id: string) =>
  Buffer.from(`${lastPublishedAt}|${id}`).toString("base64url");
const dec = (c: string): [string, string] | null => {
  const [a, b] = Buffer.from(c, "base64url").toString().split("|");
  return a && b ? [a, b] : null;
};

export function listStories(
  deps: AdminDeps,
  q: {
    q?: string | undefined;
    state?: string | undefined;
    flag?: string | undefined;
    limit: number;
    cursor?: string | undefined;
  },
) {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (q.state) {
    where.push("state = ?");
    args.push(q.state);
  }
  if (q.q?.trim()) {
    where.push("(title_fold LIKE ? OR short_id = ? OR id = ?)");
    args.push(`%${foldTr(q.q.trim())}%`, q.q.trim(), q.q.trim());
  }
  const now = nowIso(deps.clock.now());
  switch (q.flag) {
    case "pinned":
      where.push("pinned_until > ?");
      args.push(now);
      break;
    case "featured":
      where.push("is_featured = 1");
      break;
    case "breaking":
      where.push("is_breaking = 1");
      break;
    case "ai_blocked":
      where.push("ai_blocked = 1");
      break;
    case "sensitive":
      where.push("sensitive_class IS NOT NULL");
      break;
    case "election":
      where.push("election_political = 1");
      break;
  }
  const cur = q.cursor ? dec(q.cursor) : null;
  if (cur) {
    where.push("(last_published_at < ? OR (last_published_at = ? AND id < ?))");
    args.push(cur[0], cur[0], cur[1]);
  }
  const rows = deps.db.sqlite
    .prepare(
      `SELECT ${STORY_COLS} FROM stories ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY last_published_at DESC, id DESC LIMIT ?`,
    )
    .all(...args, q.limit + 1) as StoryRow[];
  const page = rows.slice(0, q.limit);
  const last = page.at(-1);
  return {
    items: page.map(toStoryDto),
    nextCursor: rows.length > q.limit && last ? enc(last.last_published_at, last.id) : null,
  };
}

export function storyDetail(deps: AdminDeps, ref: string) {
  const s = getStoryRow(deps, ref);
  const sqlite = deps.db.sqlite;
  const articles = sqlite
    .prepare(
      `SELECT a.id, a.short_id, a.title, a.url, a.state, a.published_at, a.source_id, s.name AS source_name, sa.role
       FROM story_articles sa JOIN articles a ON a.id = sa.article_id JOIN sources s ON s.id = a.source_id
       WHERE sa.story_id = ? ORDER BY a.published_at`,
    )
    .all(s.id) as Record<string, string>[];
  const ai = sqlite
    .prepare(
      `SELECT id, kind, status, review_state, report_count, grounding_score, refusal_reason, created_at
       FROM ai_outputs WHERE subject_kind = 'story' AND subject_id = ? ORDER BY created_at DESC LIMIT 30`,
    )
    .all(s.id) as Record<string, unknown>[];
  const reports = sqlite
    .prepare(
      "SELECT id, reason, note, handled, created_at FROM reports WHERE target_kind IN ('story','ai_text') AND target_id = ? ORDER BY created_at DESC LIMIT 30",
    )
    .all(s.id) as Record<string, unknown>[];
  return {
    story: toStoryDto(s),
    articles: articles.map((a) => ({
      id: a.id as string,
      shortId: a.short_id as string,
      title: a.title as string,
      url: a.url as string,
      state: a.state as string,
      publishedAt: a.published_at as string,
      sourceId: a.source_id as string,
      sourceName: a.source_name as string,
      role: a.role as string,
    })),
    aiOutputs: ai.map((o) => ({
      id: o.id as string,
      kind: o.kind as string,
      status: o.status as string,
      reviewState: o.review_state as string,
      reportCount: o.report_count as number,
      groundingScore: (o.grounding_score as number | null) ?? null,
      refusalReason: (o.refusal_reason as string | null) ?? null,
      createdAt: o.created_at as string,
    })),
    reports: reports.map((r) => ({
      id: r.id as string,
      reason: r.reason as string,
      note: (r.note as string | null) ?? null,
      handled: !!r.handled,
      createdAt: r.created_at as string,
    })),
  };
}

const touch = (deps: AdminDeps, id: string, sets: string, ...args: unknown[]) =>
  deps.db.sqlite
    .prepare(`UPDATE stories SET ${sets}, updated_at = ? WHERE id = ?`)
    .run(...args, nowIso(deps.clock.now()), id);

export type StoryAction =
  | { type: "hide"; reason?: string | undefined }
  | { type: "unhide"; reason?: string | undefined }
  | { type: "pin"; until?: string | undefined; hours?: number | undefined; reason?: string | undefined }
  | { type: "unpin" }
  | { type: "feature"; rank?: number | undefined }
  | { type: "unfeature" }
  | { type: "headline"; headline: string | null; reason?: string | undefined }
  | { type: "ai_block"; blocked: boolean; reason?: string | undefined }
  | { type: "sensitive"; sensitiveClass: string | null; reason?: string | undefined }
  | { type: "election_political"; value: boolean; reason?: string | undefined }
  | { type: "revert_ai"; reason: string }
  | { type: "recompute" };

/** One entry point for every story moderation action; each one is logged. */
export function applyStoryAction(deps: AdminDeps, ref: string, a: StoryAction, actor: string) {
  const s = getStoryRow(deps, ref);
  const sqlite = deps.db.sqlite;
  const detail: Record<string, unknown> = {};
  let reason: string | null = "reason" in a && a.reason ? a.reason : null;
  sqlite.transaction(() => {
    switch (a.type) {
      case "hide":
        if (s.state !== "visible") throw errors.conflict(`story is ${s.state}`);
        touch(deps, s.id, "state = 'hidden'");
        break;
      case "unhide": {
        if (s.state !== "hidden")
          throw errors.conflict(`story is ${s.state}, only hidden stories can be unhidden`);
        const n = (
          sqlite
            .prepare(
              "SELECT COUNT(*) AS n FROM story_articles sa JOIN articles a ON a.id = sa.article_id WHERE sa.story_id = ? AND a.state = 'visible'",
            )
            .get(s.id) as { n: number }
        ).n;
        if (n === 0) throw errors.conflict("story has no visible articles");
        touch(deps, s.id, "state = 'visible'");
        break;
      }
      case "pin": {
        const until = a.until ?? new Date(deps.clock.now() + (a.hours ?? 6) * 3_600_000).toISOString();
        if (Date.parse(until) <= deps.clock.now()) throw errors.validation("pin end must be in the future");
        touch(deps, s.id, "pinned_until = ?", until);
        detail.until = until;
        break;
      }
      case "unpin":
        touch(deps, s.id, "pinned_until = NULL");
        break;
      case "feature":
        touch(deps, s.id, "is_featured = 1, featured_rank = ?", a.rank ?? 1);
        break;
      case "unfeature":
        touch(deps, s.id, "is_featured = 0, featured_rank = NULL");
        break;
      case "headline": {
        const h = a.headline?.trim() || null;
        if (h && h.length > 160) throw errors.validation("headline too long (max 160)");
        touch(deps, s.id, "neutral_title = ?", h);
        detail.from = s.neutral_title;
        detail.to = h;
        break;
      }
      case "ai_block":
        touch(deps, s.id, "ai_blocked = ?", a.blocked ? 1 : 0);
        detail.blocked = a.blocked;
        break;
      case "sensitive": {
        touch(deps, s.id, "sensitive_class = ?", a.sensitiveClass);
        detail.from = s.sensitive_class;
        detail.to = a.sensitiveClass;
        if (a.sensitiveClass)
          detail.aiReverted = revertStoryAi(deps, s.id, `sensitive:${a.sensitiveClass}`, actor);
        break;
      }
      case "election_political":
        touch(deps, s.id, "election_political = ?", a.value ? 1 : 0);
        detail.value = a.value;
        break;
      case "revert_ai":
        detail.aiReverted = revertStoryAi(deps, s.id, a.reason, actor);
        reason = a.reason;
        break;
      case "recompute":
        recomputeStory(deps.db, s.id, nowIso(deps.clock.now()));
        refreshRanks(deps.db, { now: deps.clock.now(), electionMode: isElectionMode(deps) });
        break;
    }
    logModeration(deps, {
      actor,
      action: `story.${a.type}`,
      subjectKind: "story",
      subjectId: s.id,
      reason,
      detail,
    });
  })();
  return { story: toStoryDto(getStoryRow(deps, s.id)), detail };
}

/** Reverts the story's published AI text (all ok outputs) and blocks regeneration. Returns rows reverted. */
export function revertStoryAi(deps: AdminDeps, storyId: string, reason: string, actor: string): number {
  const outs = deps.db.sqlite
    .prepare("SELECT id FROM ai_outputs WHERE subject_kind = 'story' AND subject_id = ? AND status = 'ok'")
    .all(storyId) as { id: string }[];
  if (!outs[0]) return 0;
  revertAi(deps, outs[0].id, reason, actor);
  return outs.length;
}

export function mergeStoriesAction(
  deps: AdminDeps,
  ref: string,
  intoRef: string,
  actor: string,
  reason?: string,
) {
  const from = getStoryRow(deps, ref);
  const into = getStoryRow(deps, intoRef);
  if (from.id === into.id) throw errors.validation("cannot merge a story into itself");
  if (into.state === "merged") throw errors.conflict("target story is itself merged");
  deps.db.sqlite.transaction(() => {
    mergeStories(deps.db, into.id, from.id);
    logModeration(deps, {
      actor,
      action: "story.merge",
      subjectKind: "story",
      subjectId: from.id,
      reason: reason ?? null,
      detail: { into: into.id, fromShortId: from.short_id, intoShortId: into.short_id },
    });
  })();
  return { story: toStoryDto(getStoryRow(deps, into.id)) };
}

// ---- articles ----------------------------------------------------------------------------------

interface ArticleRow {
  id: string;
  short_id: string;
  title: string;
  url: string;
  state: string;
  hidden_reason: string | null;
  source_id: string;
  story_id: string | null;
  category: string;
  published_at: string;
  sensitive_class: string | null;
}
const ART_COLS =
  "id, short_id, title, url, state, hidden_reason, source_id, story_id, category, published_at, sensitive_class";
const toArticleDto = (a: ArticleRow) => ({
  id: a.id,
  shortId: a.short_id,
  title: a.title,
  url: a.url,
  state: a.state,
  hiddenReason: a.hidden_reason,
  sourceId: a.source_id,
  storyId: a.story_id,
  category: a.category,
  publishedAt: a.published_at,
  sensitiveClass: a.sensitive_class,
});

export function listArticles(
  deps: AdminDeps,
  q: { q?: string | undefined; sourceId?: string | undefined; state?: string | undefined; limit: number },
) {
  const where: string[] = [];
  const args: (string | number)[] = [];
  if (q.sourceId) {
    where.push("source_id = ?");
    args.push(q.sourceId);
  }
  if (q.state) {
    where.push("state = ?");
    args.push(q.state);
  }
  if (q.q?.trim()) {
    where.push("(title_fold LIKE ? OR short_id = ? OR id = ?)");
    args.push(`%${foldTr(q.q.trim())}%`, q.q.trim(), q.q.trim());
  }
  const rows = deps.db.sqlite
    .prepare(
      `SELECT ${ART_COLS} FROM articles ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY published_at DESC LIMIT ?`,
    )
    .all(...args, q.limit) as ArticleRow[];
  return { items: rows.map(toArticleDto) };
}

function getArticleRow(deps: AdminDeps, ref: string): ArticleRow {
  const a = deps.db.sqlite
    .prepare(`SELECT ${ART_COLS} FROM articles WHERE id = ? OR short_id = ?`)
    .get(ref, ref) as ArticleRow | undefined;
  if (!a) throw errors.notFound(`article not found: ${ref}`);
  return a;
}

export function applyArticleAction(
  deps: AdminDeps,
  ref: string,
  a: { type: "hide" | "unhide" | "split"; reason?: string | undefined },
  actor: string,
) {
  const art = getArticleRow(deps, ref);
  const ts = nowIso(deps.clock.now());
  const sqlite = deps.db.sqlite;
  let newStoryId: string | null = null;
  sqlite.transaction(() => {
    if (a.type === "hide") {
      if (art.state !== "visible") throw errors.conflict(`article is ${art.state}`);
      sqlite
        .prepare("UPDATE articles SET state = 'hidden', hidden_reason = ?, updated_at = ? WHERE id = ?")
        .run(`admin:${a.reason ?? ""}`.slice(0, 200), ts, art.id);
      if (art.story_id) recomputeStory(deps.db, art.story_id, ts);
    } else if (a.type === "unhide") {
      if (art.state !== "hidden")
        throw errors.conflict("only hidden articles can be unhidden (takedowns need their own resolution)");
      sqlite
        .prepare("UPDATE articles SET state = 'visible', hidden_reason = NULL, updated_at = ? WHERE id = ?")
        .run(ts, art.id);
      if (art.story_id) {
        sqlite
          .prepare("UPDATE stories SET state = 'visible', updated_at = ? WHERE id = ? AND state = 'hidden'")
          .run(ts, art.story_id);
        recomputeStory(deps.db, art.story_id, ts);
      }
    } else {
      newStoryId = splitArticle(deps.db, art.id);
    }
    logModeration(deps, {
      actor,
      action: `article.${a.type}`,
      subjectKind: "article",
      subjectId: art.id,
      reason: a.reason ?? null,
      detail: newStoryId ? { newStoryId } : undefined,
    });
  })();
  return { article: toArticleDto(getArticleRow(deps, art.id)), newStoryId };
}
