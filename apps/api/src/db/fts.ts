import { foldTr } from "@ada/shared";
import type Database from "better-sqlite3";
import { applyExtras } from "./extras";

/**
 * FTS5 over Turkish-FOLDED text. SQLite's unicode61 tokenizer does not fold dotless i
 * ("Kıbrıs" would not match "kibris"), so the folded copies live in real columns
 * (articles.title_fold / excerpt_fold, stories.title_fold / body_fold) written by app code via
 * foldTr(), and FTS is an external-content index over those columns kept in sync by triggers.
 * Queries are folded with the same function (buildMatchQuery).
 *
 * UPDATE uses ONE trigger with two ordered statements (delete old, insert new): SQLite does not
 * define the firing order of separate triggers, and a wrong order corrupts an external-content index.
 *
 * Only `state = 'visible'` rows are indexed (hidden / taken-down / duplicate rows leave the index).
 * Keyed by rowid: never VACUUM without calling rebuildFts() afterwards.
 *
 * The virtual tables are NOT part of the Drizzle schema (drizzle-kit cannot express them); call
 * applyFts() after the schema exists (initSchema/createTestDb do; production does after migrate).
 */
export function applyFts(sqlite: Database.Database): void {
  applyFtsTables(sqlite);
  applyExtras(sqlite);
}

function applyFtsTables(sqlite: Database.Database): void {
  sqlite.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
      title_fold, excerpt_fold, content='articles', content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2', prefix='2 3'
    );
    CREATE TRIGGER IF NOT EXISTS articles_fts_ai AFTER INSERT ON articles WHEN new.state = 'visible' BEGIN
      INSERT INTO articles_fts(rowid, title_fold, excerpt_fold) VALUES (new.rowid, new.title_fold, new.excerpt_fold);
    END;
    CREATE TRIGGER IF NOT EXISTS articles_fts_ad AFTER DELETE ON articles WHEN old.state = 'visible' BEGIN
      INSERT INTO articles_fts(articles_fts, rowid, title_fold, excerpt_fold) VALUES ('delete', old.rowid, old.title_fold, old.excerpt_fold);
    END;
    CREATE TRIGGER IF NOT EXISTS articles_fts_au AFTER UPDATE OF title_fold, excerpt_fold, state ON articles BEGIN
      INSERT INTO articles_fts(articles_fts, rowid, title_fold, excerpt_fold) SELECT 'delete', old.rowid, old.title_fold, old.excerpt_fold WHERE old.state = 'visible';
      INSERT INTO articles_fts(rowid, title_fold, excerpt_fold) SELECT new.rowid, new.title_fold, new.excerpt_fold WHERE new.state = 'visible';
    END;

    CREATE VIRTUAL TABLE IF NOT EXISTS stories_fts USING fts5(
      title_fold, body_fold, content='stories', content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2', prefix='2 3'
    );
    CREATE TRIGGER IF NOT EXISTS stories_fts_ai AFTER INSERT ON stories WHEN new.state = 'visible' BEGIN
      INSERT INTO stories_fts(rowid, title_fold, body_fold) VALUES (new.rowid, new.title_fold, new.body_fold);
    END;
    CREATE TRIGGER IF NOT EXISTS stories_fts_ad AFTER DELETE ON stories WHEN old.state = 'visible' BEGIN
      INSERT INTO stories_fts(stories_fts, rowid, title_fold, body_fold) VALUES ('delete', old.rowid, old.title_fold, old.body_fold);
    END;
    CREATE TRIGGER IF NOT EXISTS stories_fts_au AFTER UPDATE OF title_fold, body_fold, state ON stories BEGIN
      INSERT INTO stories_fts(stories_fts, rowid, title_fold, body_fold) SELECT 'delete', old.rowid, old.title_fold, old.body_fold WHERE old.state = 'visible';
      INSERT INTO stories_fts(rowid, title_fold, body_fold) SELECT new.rowid, new.title_fold, new.body_fold WHERE new.state = 'visible';
    END;
  `);
}

/** Rebuild both indexes from the content tables (after VACUUM, bulk import or a folding change). */
export function rebuildFts(sqlite: Database.Database): void {
  // External-content 'rebuild' indexes every row, so clear and re-add only visible ones.
  sqlite.exec(`
    INSERT INTO articles_fts(articles_fts) VALUES ('delete-all');
    INSERT INTO articles_fts(rowid, title_fold, excerpt_fold) SELECT rowid, title_fold, excerpt_fold FROM articles WHERE state = 'visible';
    INSERT INTO stories_fts(stories_fts) VALUES ('delete-all');
    INSERT INTO stories_fts(rowid, title_fold, body_fold) SELECT rowid, title_fold, body_fold FROM stories WHERE state = 'visible';
  `);
}

/**
 * Turn user input into a safe FTS5 MATCH expression: fold, split into letter/number tokens, AND them,
 * make the last token a prefix ("kibr" finds "Kıbrıs"). Returns null when nothing searchable remains.
 */
export function buildMatchQuery(
  input: string,
  opts: { prefixLast?: boolean; maxTokens?: number } = {},
): string | null {
  const tokens = (foldTr(input).match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, opts.maxTokens ?? 8);
  if (tokens.length === 0) return null;
  const prefix = opts.prefixLast ?? true;
  return tokens.map((t, i) => (prefix && i === tokens.length - 1 ? `"${t}"*` : `"${t}"`)).join(" ");
}

export interface FtsHit {
  id: string;
  rank: number;
}

/** Best matches first. Column weights: title 5x. Joins back to the content table for the id. */
export function searchArticleIds(
  sqlite: Database.Database,
  q: string,
  opts: { limit?: number; offset?: number } = {},
): FtsHit[] {
  const match = buildMatchQuery(q);
  if (!match) return [];
  return sqlite
    .prepare(
      `SELECT a.id AS id, bm25(articles_fts, 5.0, 1.0) AS rank
       FROM articles_fts JOIN articles a ON a.rowid = articles_fts.rowid
       WHERE articles_fts MATCH ? ORDER BY rank LIMIT ? OFFSET ?`,
    )
    .all(match, opts.limit ?? 20, opts.offset ?? 0) as FtsHit[];
}

export function searchStoryIds(
  sqlite: Database.Database,
  q: string,
  opts: { limit?: number; offset?: number } = {},
): FtsHit[] {
  const match = buildMatchQuery(q);
  if (!match) return [];
  return sqlite
    .prepare(
      `SELECT s.id AS id, bm25(stories_fts, 5.0, 1.0) AS rank
       FROM stories_fts JOIN stories s ON s.rowid = stories_fts.rowid
       WHERE stories_fts MATCH ? ORDER BY rank LIMIT ? OFFSET ?`,
    )
    .all(match, opts.limit ?? 20, opts.offset ?? 0) as FtsHit[];
}

/** Typeahead over story headlines: prefix match on the folded title only. */
export function suggestStoryTitles(
  sqlite: Database.Database,
  q: string,
  limit = 8,
): { id: string; title: string }[] {
  const match = buildMatchQuery(q);
  if (!match) return [];
  return sqlite
    .prepare(
      `SELECT s.id AS id, COALESCE(s.neutral_title, s.original_title) AS title
       FROM stories_fts JOIN stories s ON s.rowid = stories_fts.rowid
       WHERE stories_fts MATCH ? ORDER BY s.last_published_at DESC LIMIT ?`,
    )
    .all(`title_fold : ${match}`, limit) as { id: string; title: string }[];
}
