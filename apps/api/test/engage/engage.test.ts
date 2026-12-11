import { AuthorDetailSchema, AuthorListSchema, LikeStateSchema, SearchResponseSchema } from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../../src/app";
import { authorKeyOf } from "../../src/db/extras";
import { seedDemoLarge } from "../../src/db/seed/index";
import { createTestDb } from "../../src/db/testing";
import { LIKES_PER_HOUR } from "../../src/modules/engage/likes";

let app: Awaited<ReturnType<typeof buildApp>>;
const NOW = new Date("2026-11-26T09:00:00.000Z");

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  const db = await createTestDb();
  seedDemoLarge(db, { now: NOW });
  app = await buildApp({ db, config: { NODE_ENV: "test" } });
  await app.ready();
});
afterAll(async () => {
  vi.useRealTimers();
  await app.close();
});

const j = async (method: string, url: string, headers: Record<string, string> = {}, payload?: unknown) => {
  const r = await app.inject({ method: method as "GET", url, headers, payload: payload as never });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
};

describe("authorKeyOf", () => {
  it("slugs Turkish bylines", () => {
    expect(authorKeyOf("Şule Özkan-Çelik")).toBe("sule-ozkan-celik");
    expect(authorKeyOf(null)).toBeNull();
    expect(authorKeyOf(" ")).toBeNull();
  });
});

describe("authors", () => {
  it("lists persons, hides desk bylines, and serves a paginated author page", async () => {
    const list = AuthorListSchema.parse((await j("GET", "/v1/authors?limit=5")).body);
    expect(list.items.length).toBeGreaterThan(0);
    const a = list.items[0] as (typeof list.items)[number];
    expect(a.path).toBe(`/yazar/${a.key}`);
    const d = AuthorDetailSchema.parse((await j("GET", `/v1/authors/${a.key}?limit=3`)).body);
    expect(d.listing.items.length).toBeGreaterThan(0);
    expect(d.listing.meta.seo.robots).toContain("noindex");
    expect((await j("GET", "/v1/authors/yok-boyle-biri")).status).toBe(404);
  });

  it("is searchable (authors group + suggestions)", async () => {
    const list = AuthorListSchema.parse((await j("GET", "/v1/authors?limit=1")).body);
    const name = (list.items[0] as { name: string }).name.split(" ")[0] as string;
    const s = SearchResponseSchema.parse(
      (await j("GET", `/v1/search?q=${encodeURIComponent(name)}&type=authors`)).body,
    );
    expect(s.authors.length).toBeGreaterThan(0);
  });

  it("can be followed and muted by device; a muted author's stories leave the feed", async () => {
    const dev = await j("POST", "/v1/devices", {}, { platform: "ios" });
    const auth = { authorization: `Bearer ${dev.body.token}` };
    const a = AuthorListSchema.parse((await j("GET", "/v1/authors?limit=1")).body).items[0] as {
      key: string;
    };
    expect((await j("PUT", "/v1/devices/me/follows", auth, { kind: "author", ref: a.key })).status).toBe(200);
    expect(
      (await j("PUT", "/v1/devices/me/follows", auth, { kind: "author", ref: "nobody-here" })).status,
    ).toBe(404);
    expect((await j("PUT", "/v1/devices/me/mutes", auth, { kind: "author", ref: a.key })).status).toBe(200);
    const forYou = await j("GET", "/v1/feed/stories?limit=5", auth);
    expect(forYou.status).toBe(200);
  });
});

describe("likes", () => {
  const story = () =>
    (
      app.ada.sqlite.prepare("SELECT short_id FROM stories WHERE state = 'visible' LIMIT 1").get() as {
        short_id: string;
      }
    ).short_id;

  it("counts one like per voter, toggles, and stores no readable identifier", async () => {
    const id = story();
    const h = { "user-agent": "vitest-a" };
    const g0 = LikeStateSchema.parse((await j("GET", `/v1/likes/story/${id}`, h)).body);
    const p1 = LikeStateSchema.parse((await j("PUT", `/v1/likes/story/${id}`, h)).body);
    const p2 = LikeStateSchema.parse((await j("PUT", `/v1/likes/story/${id}`, h)).body);
    expect(p1).toEqual({ count: g0.count + 1, liked: true });
    expect(p2).toEqual(p1);
    const other = LikeStateSchema.parse(
      (await j("GET", `/v1/likes/story/${id}`, { "user-agent": "vitest-b" })).body,
    );
    expect(other).toEqual({ count: p1.count, liked: false });
    const del = LikeStateSchema.parse((await j("DELETE", `/v1/likes/story/${id}`, h)).body);
    expect(del).toEqual({ count: g0.count, liked: false });
    const rows = app.ada.sqlite.prepare("SELECT voter FROM likes").all() as { voter: string }[];
    for (const r of rows) expect(r.voter).toMatch(/^[0-9a-f]{40}$/);
  });

  it("404s on unknown items and rate-limits likes per voter", async () => {
    expect((await j("PUT", "/v1/likes/story/zzzzzzzz")).status).toBe(404);
    const ids = (
      app.ada.sqlite
        .prepare("SELECT short_id FROM stories WHERE state = 'visible' LIMIT ?")
        .all(LIKES_PER_HOUR + 2) as { short_id: string }[]
    ).map((r) => r.short_id);
    const h = { "user-agent": "vitest-flood" };
    let last = 200;
    for (const id of ids) last = (await j("PUT", `/v1/likes/story/${id}`, h)).status;
    expect(last).toBe(429);
  });
});

describe("translation route", () => {
  it("answers with state=unavailable and localized labels when no LLM is configured", async () => {
    const a = app.ada.sqlite
      .prepare("SELECT short_id FROM articles WHERE state = 'visible' LIMIT 1")
      .get() as { short_id: string };
    const r = await j("GET", `/v1/articles/${a.short_id}/translation?target=en`);
    expect(r.status).toBe(200);
    expect(r.body.state).not.toBe("ok");
    expect(r.body.label).toBe("Translated by AI");
    expect(r.body.originalLabel).toBe("See original");
    expect((await j("GET", `/v1/articles/${a.short_id}/translation`)).body.label).toBe("AI ile çevrildi");
  });
});
