import type Database from "better-sqlite3";
import { applyFts } from "./fts";
import * as schema from "./schema";

/**
 * Programmatic equivalent of `drizzle-kit push` for an empty database: generates the CREATE
 * statements from the Drizzle schema (via drizzle-kit/api) and applies them, then adds FTS.
 * Development/test tool only (drizzle-kit is a devDependency); production applies SQL migrations
 * generated once at integration time (`drizzle-kit generate`) and then calls applyFts().
 */
export async function initSchema(sqlite: Database.Database): Promise<void> {
  const { generateSQLiteDrizzleJson, generateSQLiteMigration } = await import("drizzle-kit/api");
  const empty = await generateSQLiteDrizzleJson({});
  const current = await generateSQLiteDrizzleJson(schema as unknown as Record<string, unknown>);
  const statements = await generateSQLiteMigration(empty, current);
  sqlite.transaction(() => {
    for (const stmt of statements) sqlite.exec(stmt);
  })();
  applyFts(sqlite);
}
