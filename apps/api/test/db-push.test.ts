import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { applyFts } from "../src/db/fts";

/** `db:push` (drizzle-kit CLI) must work against a temp file DB, and must not choke on FTS tables on re-run. */
describe("drizzle-kit push", () => {
  it("applies the schema to a temp database and is idempotent next to FTS tables", () => {
    const dir = join(process.cwd(), "..", "..", ".tmp", "architect", `push-${process.pid}`);
    mkdirSync(dir, { recursive: true });
    const dbPath = join(dir, "ada.db");
    const run = () =>
      execFileSync("pnpm", ["exec", "drizzle-kit", "push", "--force"], {
        cwd: process.cwd(),
        env: { ...process.env, ADA_DB_PATH: dbPath },
        encoding: "utf8",
        timeout: 120_000,
      });
    try {
      run();
      let db = new Database(dbPath);
      const names = (
        db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]
      ).map((r) => r.name);
      expect(names).toEqual(expect.arrayContaining(["articles", "stories", "devices", "ai_outputs"]));
      db.close();
      // add FTS next to the pushed tables, then push again: FTS shadow tables must be left alone
      db = new Database(dbPath);
      applyFts(db);
      db.close();
      run();
      db = new Database(dbPath);
      const after = (
        db.prepare("SELECT name FROM sqlite_master WHERE name LIKE '%_fts%'").all() as { name: string }[]
      ).map((r) => r.name);
      expect(after).toEqual(expect.arrayContaining(["articles_fts", "stories_fts", "articles_fts_data"]));
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 180_000);
});
