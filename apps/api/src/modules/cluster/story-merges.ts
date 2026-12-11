import type Database from "better-sqlite3";
import { ensureDedupeTables } from "../dedupe/embed";

/** Newest story merges for the admin audit view (who / why / how sure, was it undone, were both sides pushed). */
export function listStoryMerges(sqlite: Database.Database, limit = 100, kind?: string) {
  ensureDedupeTables(sqlite);
  return sqlite
    .prepare(
      `SELECT m.id, m.kind, m.p, m.reason, m.pushed_both AS pushedBoth, m.actor, m.created_at AS at, m.undone_at AS undoneAt,
              m.kept_id AS keptId, k.short_id AS keptShortId, k.original_title AS keptTitle,
              m.dropped_id AS droppedId, d.short_id AS droppedShortId, d.original_title AS droppedTitle,
              json_array_length(m.article_ids) AS articles
       FROM story_merges m
       LEFT JOIN stories k ON k.id = m.kept_id LEFT JOIN stories d ON d.id = m.dropped_id
       ${kind ? "WHERE m.kind = ?" : ""}
       ORDER BY m.id DESC LIMIT ?`,
    )
    .all(...(kind ? [kind, limit] : [limit]));
}
