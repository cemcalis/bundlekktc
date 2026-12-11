import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { applyFts } from "./fts";
import type { AdaDb } from "./index";
import { seedDemo } from "./seed";

/** apps/api/drizzle, found from src/db (tsx) or dist (tsup bundle) by walking up. */
export function migrationsFolder(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 5; i++) {
    const cand = join(dir, "drizzle");
    if (existsSync(join(cand, "meta", "_journal.json"))) return resolve(cand);
    dir = dirname(dir);
  }
  throw new Error("drizzle migrations folder not found (apps/api/drizzle)");
}

/**
 * Brings the database to the current schema on boot: runtime SQL migrations (drizzle/), then the FTS5
 * tables/triggers drizzle cannot express. A database created by `db:push` / initSchema (tables present, no
 * migration journal) is adopted as-is: only FTS is (re)applied, so dev databases keep working.
 */
export function migrateDb(handle: AdaDb): { adopted: boolean } {
  const { sqlite, db } = handle;
  const hasTables = !!sqlite
    .prepare("select 1 from sqlite_master where type='table' and name='sources'")
    .get();
  const hasJournal = !!sqlite
    .prepare("select 1 from sqlite_master where type='table' and name='__drizzle_migrations'")
    .get();
  const adopted = hasTables && !hasJournal;
  if (!adopted) migrate(db, { migrationsFolder: migrationsFolder() });
  applyFts(sqlite);
  return { adopted };
}

/** Development convenience: an empty database gets the demo dataset (ADA_SEED_DEMO_ON_EMPTY). */
export function seedDemoIfEmpty(handle: AdaDb): number | null {
  const n = (handle.sqlite.prepare("select count(*) as n from stories").get() as { n: number }).n;
  if (n > 0) return null;
  seedDemo(handle);
  return (handle.sqlite.prepare("select count(*) as n from stories").get() as { n: number }).n;
}
