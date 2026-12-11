import { slugifyTr } from "@ada/shared";
import type Database from "better-sqlite3";
import { applyAccountTables } from "../modules/accounts/tables";
import { applyPushTables } from "../modules/push/tables";

/** Stable key of a byline: ASCII slug (null when empty). Shared by ingest, the backfill and the authors API. */
export function authorKeyOf(author: string | null | undefined): string | null {
  if (!author) return null;
  const k = slugifyTr(author, 60);
  return k.length >= 2 ? k : null;
}

/**
 * Idempotent additions that must exist for every database flavour (migrated, push-created, adopted dev DB, tests):
 *  - articles.author_key (+ index) and a backfill from `author`
 *  - likes: anonymous like counters (voter = salted hash, never an id or IP)
 * Called at the end of applyFts(), the universal post-schema hook.
 */
export function applyExtras(sqlite: Database.Database): void {
  const cols = sqlite.prepare("PRAGMA table_info(articles)").all() as { name: string }[];
  if (cols.length && !cols.some((c) => c.name === "author_key")) {
    sqlite.exec("ALTER TABLE articles ADD COLUMN author_key text");
  }
  sqlite.exec(`
    CREATE INDEX IF NOT EXISTS articles_author_idx ON articles (author_key, published_at);
    CREATE TABLE IF NOT EXISTS likes (
      subject text NOT NULL,
      subject_id text NOT NULL,
      voter text NOT NULL,
      created_at text NOT NULL,
      PRIMARY KEY (subject, subject_id, voter)
    );
  `);
  applyPushTables(sqlite); // push-realtime: campaigns, inbox, templates, test devices (leaf file, idempotent)
  applyAccountTables(sqlite); // growth: accounts, sessions, passkeys, login codes (leaf file, idempotent)
  const todo = sqlite
    .prepare("SELECT DISTINCT author FROM articles WHERE author IS NOT NULL AND author_key IS NULL")
    .all() as { author: string }[];
  if (todo.length) {
    const upd = sqlite.prepare("UPDATE articles SET author_key = ? WHERE author = ? AND author_key IS NULL");
    sqlite.transaction(() => {
      for (const { author } of todo) {
        const k = authorKeyOf(author);
        if (k) upd.run(k, author);
      }
    })();
  }
}

/** Fictional demo bylines (a stable few per source) so author pages and search have data in dev. */
const DEMO_BYLINES = [
  "Deniz Aksoy",
  "Selin Korkmaz",
  "Can Yıldırım",
  "Ece Demirel",
  "Kerem Arslan",
  "Naz Öztürk",
];
export function demoAuthor(sourceId: string, i: number): string | null {
  const h = [...sourceId].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  return i % 3 === 2 ? null : (DEMO_BYLINES[(h + i) % DEMO_BYLINES.length] as string);
}
