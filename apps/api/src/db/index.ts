import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type AdaDb = ReturnType<typeof createDb>;

/**
 * Open (and configure) the SQLite database.
 * `path` may be a file path or ":memory:" (tests).
 */
export function createDb(path: string) {
  const isMemory = path === ":memory:";
  if (!isMemory) mkdirSync(dirname(resolve(path)), { recursive: true });

  const sqlite = new Database(path);
  if (!isMemory) sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");

  const db = drizzle(sqlite, { schema });
  return {
    db,
    sqlite,
    schema,
    close: () => {
      if (sqlite.open) sqlite.close();
    },
  };
}
