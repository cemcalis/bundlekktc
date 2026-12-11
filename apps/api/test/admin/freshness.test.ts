import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, buildApp } from "../../src/app";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { isSystemic, median, percentile, silenceThresholdHours } from "../../src/modules/admin/freshness";

const TOKEN = "test-admin-token-0123456789";

describe("freshness maths", () => {
  it("median and percentile", () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95)).toBe(10);
    expect(percentile([5], 0.95)).toBe(5);
  });
  it("silence threshold is 3x the median gap, bounded to 2..72 hours", () => {
    expect(silenceThresholdHours(0.1)).toBe(2);
    expect(silenceThresholdHours(2)).toBe(6);
    expect(silenceThresholdHours(40)).toBe(72);
  });
});

describe("systemic silence", () => {
  it("one dead publisher is not a pipeline outage, most of them at once is", () => {
    expect(isSystemic(1, 40)).toBe(false);
    expect(isSystemic(4, 5)).toBe(false);
    expect(isSystemic(20, 40)).toBe(false);
    expect(isSystemic(30, 40)).toBe(true);
    expect(isSystemic(5, 0)).toBe(false);
  });
});

describe("GET /v1/admin/freshness", () => {
  let app: App;
  beforeAll(async () => {
    const db = await createTestDb();
    seedDemo(db);
    app = await buildApp({
      db,
      config: { NODE_ENV: "test", ADA_ADMIN_TOKEN: TOKEN, ADA_ELECTION_MODE: false },
    });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });

  it("needs the admin token", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/admin/freshness" })).statusCode).toBe(401);
  });

  it("returns per-source freshness, image coverage and ingest lag", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/v1/admin/freshness",
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(res.statusCode).toBe(200);
    const b = res.json();
    expect(Array.isArray(b.sources)).toBe(true);
    expect(b.sources.length).toBeGreaterThan(0);
    expect(b).toHaveProperty("images.coveragePct");
    expect(b).toHaveProperty("ingestLag.sample");
    for (const s of b.sources) {
      expect(typeof s.silent).toBe("boolean");
      if (s.imageCoveragePct != null) expect(s.imageCoveragePct).toBeGreaterThanOrEqual(0);
      if (s.imageCoveragePct != null) expect(s.imageCoveragePct).toBeLessThanOrEqual(100);
    }
  });

  it("flags a source that went quiet far beyond its usual rhythm", async () => {
    const db = await createTestDb();
    seedDemo(db);
    const sqlite = db.sqlite;
    const src = sqlite.prepare("SELECT id FROM sources WHERE enabled = 1 LIMIT 1").get() as { id: string };
    const tpl = sqlite.prepare("SELECT * FROM articles LIMIT 1").get() as Record<string, unknown>;
    sqlite.prepare("DELETE FROM articles WHERE source_id = ?").run(src.id);
    // 12 articles, one per hour, ending 20 hours ago: median gap 1 h -> threshold 3 h -> silent for 20 h.
    const end = Date.now() - 20 * 3_600_000;
    const cols = Object.keys(tpl);
    const ins = sqlite.prepare(
      `INSERT INTO articles (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`,
    );
    for (let i = 0; i < 12; i++) {
      const t = new Date(end - (11 - i) * 3_600_000).toISOString();
      const row = {
        ...tpl,
        id: `fr-art-${i}`,
        short_id: `frsh${i}`,
        source_id: src.id,
        url: `https://example.test/fr-${i}`,
        url_hash: `frhash${i}`,
        slug: `fr-${i}`,
        state: "visible",
        published_at: t,
        fetched_at: t,
      } as Record<string, unknown>;
      ins.run(...cols.map((c) => row[c]));
    }
    const { freshnessReport } = await import("../../src/modules/admin/freshness");
    const rep = freshnessReport({ db, clock: { now: () => Date.now() } } as never);
    const mine = rep.sources.find((s) => s.sourceId === src.id);
    expect(mine?.silent).toBe(true);
    expect(mine?.medianGapHours).toBe(1);
    expect(rep.silentSources).toBeGreaterThanOrEqual(1);
  });
});
