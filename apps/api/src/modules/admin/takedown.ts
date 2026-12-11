import { nowIso } from "../../db/util";
import { errors } from "../../lib/errors";
import { revertAi } from "../ai/reports";
import { recomputeStory } from "../cluster/service";
import { purgeImages } from "../images/service";
import { setSourceOverrides, setSourceStatus } from "../ingest/registry";
import { logModeration } from "./settings";
import type { AdminDeps } from "./types";

interface TakedownRow {
  id: string;
  source_id: string | null;
  url: string | null;
  scope: string;
  status: string;
  requester_name: string;
}

export interface TakedownReport {
  id: string;
  scope: string[];
  sourceId: string | null;
  articlesTakenDown: number;
  storiesAffected: number;
  imagesPurged: number;
  aiReverted: number;
  sourceStatus: string | null;
}

/** Conservative interim snippet cap when a publisher asks for shorter snippets without a number. */
const INTERIM_SNIPPET_CHARS = 120;

/**
 * Applies the interim measure of a takedown request in ONE transaction (ARCHITECTURE section 6/12):
 * source status, items -> taken_down, image purge, AI revert, takedown row + moderation_log.
 * Stories lose their FTS rows through the existing triggers; pages answer 410.
 */
export async function applyTakedown(deps: AdminDeps, id: string, actor: string): Promise<TakedownReport> {
  const sqlite = deps.db.sqlite;
  const row = sqlite.prepare("SELECT * FROM takedowns WHERE id = ?").get(id) as TakedownRow | undefined;
  if (!row) throw errors.notFound("takedown not found");
  const scope = JSON.parse(row.scope) as string[];
  const now = deps.clock.now();
  const ts = nowIso(now);

  const article = row.url
    ? (sqlite.prepare("SELECT id, source_id FROM articles WHERE url = ? LIMIT 1").get(row.url) as
        | { id: string; source_id: string }
        | undefined)
    : undefined;
  const sourceId = row.source_id ?? article?.source_id ?? null;
  const needsSource = scope.some((s) => s !== "remove_item");
  if (needsSource && !sourceId)
    throw errors.validation("takedown has no source: set sourceId before applying");
  if (sourceId && !sqlite.prepare("SELECT 1 FROM sources WHERE id = ?").get(sourceId)) {
    throw errors.notFound(`unknown source ${sourceId}`);
  }

  const report: TakedownReport = {
    id,
    scope,
    sourceId,
    articlesTakenDown: 0,
    storiesAffected: 0,
    imagesPurged: 0,
    aiReverted: 0,
    sourceStatus: null,
  };

  sqlite.transaction(() => {
    const stories = new Set<string>();
    const takeArticles = (rows: { id: string; story_id: string | null }[]) => {
      const upd = sqlite.prepare(
        "UPDATE articles SET state = 'taken_down', hidden_reason = ?, updated_at = ? WHERE id = ? AND state != 'taken_down'",
      );
      for (const a of rows) {
        report.articlesTakenDown += upd.run(`takedown:${id}`, ts, a.id).changes;
        if (a.story_id) stories.add(a.story_id);
      }
    };

    if (scope.includes("remove_source") && sourceId) {
      setSourceStatus(deps.db, sourceId, "taken_down", `takedown:${id}`, now);
      report.sourceStatus = "taken_down";
      takeArticles(
        sqlite.prepare("SELECT id, story_id FROM articles WHERE source_id = ?").all(sourceId) as {
          id: string;
          story_id: string | null;
        }[],
      );
      report.imagesPurged += purgeImages(deps, { sourceId });
    }
    if (scope.includes("remove_item")) {
      const items = row.url
        ? (sqlite.prepare("SELECT id, story_id FROM articles WHERE url = ?").all(row.url) as {
            id: string;
            story_id: string | null;
          }[])
        : [];
      if (items.length === 0 && !scope.includes("remove_source")) {
        throw errors.notFound("no article matches the takedown url");
      }
      takeArticles(items);
      for (const a of items) report.imagesPurged += purgeImages(deps, { articleId: a.id });
    }
    if (sourceId && !scope.includes("remove_source")) {
      if (scope.includes("headline_link_only")) {
        setSourceOverrides(
          deps.db,
          sourceId,
          {
            license: { reuse: "link-only", aiProcessing: "none", socialImages: false },
            content: { mode: "summary", fetchArticleForAI: false },
            images: { social: false },
          },
          now,
        );
        for (const s of storiesOfSource(deps, sourceId)) stories.add(s);
      } else if (scope.includes("no_ai")) {
        setSourceOverrides(
          deps.db,
          sourceId,
          {
            license: { reuse: "snippet+link", aiProcessing: "none", socialImages: false },
            content: { fetchArticleForAI: false },
          },
          now,
        );
        for (const s of storiesOfSource(deps, sourceId)) stories.add(s);
      }
      if (scope.includes("no_images")) {
        setSourceOverrides(
          deps.db,
          sourceId,
          { images: { proxy: false, ogImage: false, social: false }, license: { socialImages: false } },
          now,
        );
        report.imagesPurged += purgeImages(deps, { sourceId });
      }
      if (scope.includes("no_social") && !scope.includes("no_images")) {
        setSourceOverrides(
          deps.db,
          sourceId,
          { images: { social: false }, license: { socialImages: false } },
          now,
        );
      }
      if (scope.includes("snippet_length")) {
        setSourceOverrides(deps.db, sourceId, { license: { maxSnippet: INTERIM_SNIPPET_CHARS } }, now);
      }
    }

    // AI revert: any story touched by an AI-relevant measure loses its published AI text.
    const aiRelevant =
      scope.includes("remove_source") ||
      scope.includes("remove_item") ||
      scope.includes("no_ai") ||
      scope.includes("headline_link_only");
    for (const sid of stories) {
      if (aiRelevant) {
        const outs = sqlite
          .prepare(
            "SELECT id FROM ai_outputs WHERE subject_kind = 'story' AND subject_id = ? AND status = 'ok'",
          )
          .all(sid) as { id: string }[];
        if (outs[0]) {
          revertAi(deps, outs[0].id, `takedown:${id}`, actor);
          report.aiReverted += outs.length;
        }
      }
      const visible = sqlite
        .prepare(
          `SELECT COUNT(*) AS n FROM story_articles sa JOIN articles a ON a.id = sa.article_id
           WHERE sa.story_id = ? AND a.state = 'visible'`,
        )
        .get(sid) as { n: number };
      if (visible.n === 0) {
        sqlite.prepare("UPDATE stories SET state = 'taken_down', updated_at = ? WHERE id = ?").run(ts, sid);
      } else {
        recomputeStory(deps.db, sid, ts);
      }
    }
    // article-level AI output of removed items
    if (scope.includes("remove_source") || scope.includes("remove_item")) {
      sqlite
        .prepare(
          `UPDATE ai_outputs SET status = 'reverted', review_state = 'flagged', updated_at = ?
           WHERE subject_kind = 'article' AND status = 'ok'
             AND subject_id IN (SELECT id FROM articles WHERE state = 'taken_down' AND hidden_reason = ?)`,
        )
        .run(ts, `takedown:${id}`);
    }
    report.storiesAffected = stories.size;

    sqlite
      .prepare(
        `UPDATE takedowns SET status = CASE WHEN status IN ('decided','rejected') THEN status ELSE 'interim_applied' END,
         source_id = COALESCE(source_id, ?), interim_applied_at = COALESCE(interim_applied_at, ?), handled_by = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(sourceId, ts, actor, ts, id);
    logModeration(deps, {
      actor,
      action: "takedown.apply",
      subjectKind: "takedown",
      subjectId: id,
      reason: scope.join(","),
      detail: report,
    });
  })();
  return report;
}

function storiesOfSource(deps: AdminDeps, sourceId: string): string[] {
  return (
    deps.db.sqlite
      .prepare(
        `SELECT DISTINCT sa.story_id AS id FROM story_articles sa JOIN articles a ON a.id = sa.article_id WHERE a.source_id = ?`,
      )
      .all(sourceId) as { id: string }[]
  ).map((r) => r.id);
}
