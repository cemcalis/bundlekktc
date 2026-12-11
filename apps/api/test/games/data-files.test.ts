import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "../../src/app";
import { createTestDb } from "../../src/db/testing";
import { loadWordLists } from "../../src/modules/games/kelime";

const dir = join(__dirname, "../../data/games");

describe("games data files (boot guard)", () => {
  it.each(["answers.json", "valid.json", "esle-bank.json"])("%s is committed, non-empty JSON", (f) => {
    expect(existsSync(join(dir, f))).toBe(true);
    const v = JSON.parse(readFileSync(join(dir, f), "utf8"));
    expect(Array.isArray(v) ? v.length : Object.keys(v).length).toBeGreaterThan(0);
  });

  it("word lists load and every answer is a valid guess", () => {
    const l = loadWordLists();
    expect(l.answers.length).toBeGreaterThan(300);
    for (const a of l.answers) expect(l.valid.has(a)).toBe(true);
  });

  it("the full app boots with the games module and serves /v1/games/today", async () => {
    const app = await buildApp({ db: await createTestDb(), config: { NODE_ENV: "test" } });
    await app.ready();
    const r = await app.inject({ method: "GET", url: "/v1/games/today" });
    await app.close();
    expect(r.statusCode).toBe(200);
  });
});
