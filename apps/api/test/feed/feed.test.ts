import {
  ArticleDetailSchema,
  ArticleListingSchema,
  ConfigResponseSchema,
  HomeFeedSchema,
  PublicSourceSchema,
  SourceListSchema,
  StoryDetailSchema,
  StoryListingSchema,
  TopicListSchema,
} from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addStory, makeSeededApp, NOW } from "./helpers";

let ctx: Awaited<ReturnType<typeof makeSeededApp>>;
beforeAll(async () => {
  // fixtures are stamped at NOW; windowed listings (popular = 72 h) read the wall clock, so pin Date to it
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  ctx = await makeSeededApp();
});
afterAll(async () => {
  vi.useRealTimers();
  await ctx.close();
});

const get = (url: string, headers: Record<string, string> = {}) =>
  ctx.app.inject({ method: "GET", url, headers });

describe("public read API contract", () => {
  it("config", async () => {
    const r = await get("/v1/config");
    expect(r.statusCode).toBe(200);
    ConfigResponseSchema.parse(r.json());
  });

  it("home feed has sections and valid cards", async () => {
    const r = await get("/v1/feed/home");
    expect(r.statusCode).toBe(200);
    const home = HomeFeedSchema.parse(r.json());
    expect(home.sections.length).toBeGreaterThan(0);
    expect(r.headers["cache-control"]).toMatch(/stale-while-revalidate/);
  });

  it("serves ETag and 304", async () => {
    // generatedAt is floored to 30 s: retry if a window boundary falls between the two calls
    let status = 0;
    for (let i = 0; i < 3 && status !== 304; i++) {
      const a = await get("/v1/feed/home");
      const etag = a.headers.etag as string;
      expect(etag).toBeTruthy();
      status = (await get("/v1/feed/home", { "if-none-match": etag })).statusCode;
    }
    expect(status).toBe(304);
  });

  it.each([
    "/v1/feed/region/kktc",
    "/v1/feed/region/tr",
    "/v1/feed/region/world",
    "/v1/feed/category/gundem",
    "/v1/feed/category/spor",
    "/v1/feed/topic/girne",
    "/v1/feed/district/girne",
    "/v1/popular",
  ])("listing %s validates", async (url) => {
    const r = await get(url);
    expect(r.statusCode, r.body.slice(0, 300)).toBe(200);
    const page = StoryListingSchema.parse(r.json());
    expect(page.items.length).toBeGreaterThan(0);
  });

  it("paginates the latest feed without repeats", async () => {
    const seen = new Set<string>();
    let cursor: string | null = null;
    let pages = 0;
    do {
      const r = await get(`/v1/feed/region/kktc?limit=20${cursor ? `&cursor=${cursor}` : ""}`);
      const page = StoryListingSchema.parse(r.json());
      for (const s of page.items) {
        expect(seen.has(s.id)).toBe(false);
        seen.add(s.id);
      }
      cursor = page.nextCursor;
      pages++;
    } while (cursor && pages < 12);
    expect(seen.size).toBeGreaterThan(40);
  });

  it("rejects an invalid cursor and unknown category", async () => {
    expect((await get("/v1/feed/region/kktc?cursor=@@")).statusCode).toBe(400);
    expect((await get("/v1/feed/category/nope")).statusCode).toBe(404);
  });

  it("story and article detail, related, archive, source hub", async () => {
    const list = StoryListingSchema.parse((await get("/v1/feed/region/kktc?limit=30")).json());
    const card = list.items.find((s) => s.sourceCount > 1) ?? list.items[0]!;
    const sr = await get(`/v1/stories/${card.shortId}`);
    expect(sr.statusCode, sr.body.slice(0, 300)).toBe(200);
    const story = StoryDetailSchema.parse(sr.json());
    expect((await get(`/v1/stories/${card.id}`)).statusCode).toBe(200);
    expect(story.sources.length).toBeGreaterThan(0);
    const art = story.sources[0]!.article;
    const ar = await get(`/v1/articles/${art.shortId}`);
    expect(ar.statusCode, ar.body.slice(0, 300)).toBe(200);
    ArticleDetailSchema.parse(ar.json());
    const rel = await get(`/v1/related/${card.id}`);
    expect(rel.statusCode).toBe(200);
    const day = story.firstPublishedAt.slice(0, 10).split("-");
    const arc = await get(`/v1/archive/${day[0]}/${day[1]}/${day[2]}`);
    expect(arc.statusCode).toBe(200);
    ArticleListingSchema.parse(arc.json());
    const src = await get(`/v1/feed/source/${art.source.id}`);
    expect(src.statusCode).toBe(200);
    ArticleListingSchema.parse(src.json());
  });

  it("topics and sources", async () => {
    TopicListSchema.parse((await get("/v1/topics")).json());
    const sl = SourceListSchema.parse((await get("/v1/sources")).json());
    expect(sl.items.length).toBeGreaterThan(5);
    PublicSourceSchema.parse((await get(`/v1/sources/${sl.items[0]!.id}`)).json());
    expect((await get("/v1/sources/unknown-source")).statusCode).toBe(404);
  });

  it("hidden and taken-down stories are excluded and 410/404", async () => {
    const src = ctx.app.ada.sqlite.prepare("SELECT id FROM sources LIMIT 1").get() as { id: string };
    const { sid } = addStory(
      ctx.app.ada,
      src.id,
      "Kaldırılan Test Haberi Zeytin",
      "x",
      "gundem",
      "taken_down",
    );
    const row = ctx.app.ada.sqlite.prepare("SELECT short_id FROM stories WHERE id = ?").get(sid) as {
      short_id: string;
    };
    const r = await get(`/v1/stories/${row.short_id}`);
    expect([404, 410]).toContain(r.statusCode);
    const feed = await get("/v1/feed/category/gundem?limit=50");
    expect(feed.body).not.toContain("Kaldırılan Test Haberi");
  });

  it("applies device mutes when a token is present", async () => {
    const db = ctx.app.ada.sqlite;
    const { createHash } = await import("node:crypto");
    const token = "t".repeat(32);
    const deviceCols = (
      db.prepare("PRAGMA table_info(devices)").all() as {
        name: string;
        notnull: number;
        dflt_value: unknown;
      }[]
    ).filter((c) => c.notnull && c.dflt_value === null);
    const vals: Record<string, unknown> = {
      id: "dev1",
      token_hash: createHash("sha256").update(token).digest("hex"),
    };
    for (const c of deviceCols)
      if (!(c.name in vals)) vals[c.name] = c.name.endsWith("_at") ? new Date().toISOString() : "x";
    db.prepare(
      `INSERT INTO devices (${Object.keys(vals).join(",")}) VALUES (${Object.keys(vals)
        .map(() => "?")
        .join(",")})`,
    ).run(...Object.values(vals));
    const mCols = (
      db.prepare("PRAGMA table_info(mutes)").all() as { name: string; notnull: number; dflt_value: unknown }[]
    ).filter((c) => c.notnull && c.dflt_value === null);
    const mv: Record<string, unknown> = { device_id: "dev1", kind: "category", ref: "spor" };
    for (const c of mCols)
      if (!(c.name in mv))
        mv[c.name] = c.name === "id" ? "m1" : c.name.endsWith("_at") ? new Date().toISOString() : "x";
    db.prepare(
      `INSERT INTO mutes (${Object.keys(mv).join(",")}) VALUES (${Object.keys(mv)
        .map(() => "?")
        .join(",")})`,
    ).run(...Object.values(mv));
    const anon = StoryListingSchema.parse((await get("/v1/feed/region/kktc?limit=50")).json());
    const mine = StoryListingSchema.parse(
      (await get("/v1/feed/region/kktc?limit=50", { authorization: `Bearer ${token}` })).json(),
    );
    expect(anon.items.some((s) => s.category === "spor")).toBe(true);
    expect(mine.items.some((s) => s.category === "spor")).toBe(false);
  });

  it("labels follow Accept-Language", async () => {
    const tr = await get("/v1/feed/category/gundem", { "accept-language": "tr" });
    const en = await get("/v1/feed/category/gundem", { "accept-language": "en" });
    expect(StoryListingSchema.parse(tr.json()).meta.title).not.toBe(
      StoryListingSchema.parse(en.json()).meta.title,
    );
  });
});
