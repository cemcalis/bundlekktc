import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { createDb } from "../../src/db";
import { migrateDb, seedDemoIfEmpty } from "../../src/db/bootstrap";
import { initSchema } from "../../src/db/push";
import { createTestDb } from "../../src/db/testing";
import { errors } from "../../src/lib/errors";

const dir = mkdtempSync(join(tmpdir(), "ada-boot-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const tables = (h: ReturnType<typeof createDb>) =>
  (
    h.sqlite
      .prepare(
        "select name from sqlite_master where type='table' and name not like '\\_%' escape '\\' and name not like 'sqlite_%' order by name",
      )
      .all() as { name: string }[]
  ).map((r) => r.name);

describe("database bootstrap", () => {
  it("SQL migrations produce the same tables as the drizzle schema push, plus FTS", async () => {
    const a = createDb(join(dir, "mig.db"));
    expect(migrateDb(a).adopted).toBe(false);
    const b = createDb(":memory:");
    await initSchema(b.sqlite);
    expect(tables(a)).toEqual(tables(b));
    expect(tables(a)).toContain("articles_fts");
    expect(migrateDb(a).adopted).toBe(false); // idempotent
    expect(seedDemoIfEmpty(a)).toBeGreaterThan(0);
    expect(seedDemoIfEmpty(a)).toBeNull();
    a.close();
    b.close();
  });

  it("adopts a push-created database without touching data", async () => {
    const h = createDb(join(dir, "push.db"));
    await initSchema(h.sqlite);
    expect(migrateDb(h).adopted).toBe(true);
    h.close();
  });
});

describe("global error handler", () => {
  it("maps AppError.status and zod failures to the contract", async () => {
    const app = await buildApp({ db: await createTestDb(), config: { NODE_ENV: "test" } });
    app.get("/__boom", async () => {
      throw errors.notFound("nope");
    });
    await app.ready();
    const r = await app.inject({ url: "/__boom" });
    expect(r.statusCode).toBe(404);
    expect(r.json().error.code).toBe("not_found");
    const v = await app.inject({ url: "/v1/feed/home?region=bogus" });
    expect(v.statusCode).toBe(422);
    expect(v.json().error.code).toBe("validation_failed");
    await app.close();
  });
});
