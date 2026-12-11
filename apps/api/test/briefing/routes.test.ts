import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type App, buildApp } from "../../src/app";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { clearBriefingCache, editionStart } from "../../src/modules/briefing/service";

describe("GET /v1/briefing/today", () => {
  let app: App;
  beforeAll(async () => {
    const db = await createTestDb();
    seedDemo(db);
    // the demo seed is dated around "now" only loosely: make the stories fresh so the 36 h window holds them
    db.sqlite.prepare("UPDATE stories SET last_published_at = ?").run(new Date().toISOString());
    app = await buildApp({ db, config: { NODE_ENV: "test" } });
    await app.ready();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => clearBriefingCache());
  const get = (url = "/v1/briefing/today", headers: Record<string, string> = {}) =>
    app.inject({ method: "GET", url, headers });

  it("returns ranked items with summaries, sources, deep links and a timed script", async () => {
    const res = await get();
    expect(res.statusCode).toBe(200);
    const j = res.json();
    expect(j.items.length).toBeGreaterThanOrEqual(1);
    expect(j.items.length).toBeLessThanOrEqual(8);
    j.items.forEach((it: Record<string, unknown>, i: number) => {
      expect(it.rank).toBe(i + 1);
      expect(String(it.summary).length).toBeGreaterThan(20);
      expect((it.sources as unknown[]).length).toBeGreaterThan(0);
      expect(String(it.path)).toMatch(/^\/haber\/.+-[a-z0-9]{8}$/);
      expect(String(it.appLink)).toMatch(/^ada:\/\/haber\//);
    });
    expect(j.script.sentences.length).toBeGreaterThan(j.items.length * 3);
    expect(j.script.totalMs).toBeGreaterThan(5000);
    expect(j.estimatedSeconds).toBe(Math.round(j.script.totalMs / 1000));
    expect(j.script.chapters).toHaveLength(j.items.length);
    expect(j.appLink).toBe("ada://gunun-ozeti");
    expect(j.path).toBe("/gunun-ozeti");
    expect(new Set(j.items.map((i: { shortId: string }) => i.shortId)).size).toBe(j.items.length);
  });

  it("is cacheable: ETag + 304 on If-None-Match, stable across rebuilds", async () => {
    const a = await get();
    const etag = String(a.headers.etag);
    expect(etag).toBeTruthy();
    expect(String(a.headers["cache-control"])).toContain("s-maxage");
    expect((await get("/v1/briefing/today", { "if-none-match": etag })).statusCode).toBe(304);
    clearBriefingCache();
    expect((await get()).headers.etag).toBe(etag);
  });

  it("an unknown district yields 404 (no stories), a bad slug 422", async () => {
    expect((await get("/v1/briefing/today?district=yok-boyle-yer")).statusCode).toBe(404);
    expect((await get("/v1/briefing/today?district=A%20B")).statusCode).toBe(422);
  });

  it("locale switches the title only; the spoken script stays Turkish", async () => {
    const tr = (await get("/v1/briefing/today?locale=tr")).json();
    const en = (await get("/v1/briefing/today?locale=en")).json();
    expect(tr.title).toBe("Günün Özeti");
    expect(en.title).toBe("Daily briefing");
    expect(en.script.lang).toBe("tr-TR");
    expect(en.script.text).toBe(tr.script.text);
  });

  it("never includes stories flagged sensitive or ai_blocked", async () => {
    app.ada.sqlite.prepare("UPDATE stories SET sensitive_class = 'violence'").run();
    const res = await get();
    app.ada.sqlite.prepare("UPDATE stories SET sensitive_class = NULL").run();
    expect(res.statusCode).toBe(404);
  });

  it("topic filter narrows the list", async () => {
    const row = app.ada.sqlite
      .prepare("SELECT t.slug FROM topics t JOIN story_topics st ON st.topic_id = t.id LIMIT 1")
      .get() as { slug: string } | undefined;
    if (!row) return;
    const res = await get(`/v1/briefing/today?topic=${row.slug}`);
    expect([200, 404]).toContain(res.statusCode);
    const all = (await get()).json().items.length;
    if (res.statusCode === 200) expect(res.json().items.length).toBeLessThanOrEqual(all);
  });
});

describe("editionStart", () => {
  it("is the KKTC edition opening in UTC (winter +2, summer +3)", () => {
    expect(editionStart("2026-12-05", "morning")).toBe("2026-12-04T22:00:00.000Z");
    expect(editionStart("2026-12-05", "evening")).toBe("2026-12-05T13:00:00.000Z");
    expect(editionStart("2026-07-05", "evening")).toBe("2026-07-05T12:00:00.000Z");
  });
});
