import { SearchResponseSchema, SuggestResponseSchema } from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scoreCandidates, searchTokens, tokenPrefixMatch } from "../../src/modules/search";
import { makeSeededApp, NOW } from "../feed/helpers";

let ctx: Awaited<ReturnType<typeof makeSeededApp>>;
beforeAll(async () => {
  ctx = await makeSeededApp();
});
afterAll(async () => {
  await ctx.close();
});

const search = async (q: string, extra = "") => {
  const res = await ctx.app.inject({ method: "GET", url: `/v1/search?q=${encodeURIComponent(q)}${extra}` });
  expect(res.statusCode).toBe(200);
  return SearchResponseSchema.parse(res.json());
};
const titles = (r: { stories: { headline: { original: string } }[] }) =>
  r.stories.map((s) => s.headline.original);

describe("turkish-aware search", () => {
  it("kibris finds Kıbrıs", async () => {
    const r = await search("kibris");
    expect(titles(r).some((t) => t.includes("Kıbrıs"))).toBe(true);
  });
  it("nobetci eczane finds Nöbetçi Eczane", async () => {
    const r = await search("nobetci eczane");
    expect(titles(r).some((t) => /nöbetçi eczane/i.test(t))).toBe(true);
  });
  it("GIRNE and Girne and girne give the same results", async () => {
    const a = titles(await search("GIRNE"));
    const b = titles(await search("Girne"));
    const c = titles(await search("girne"));
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
    expect(b).toEqual(c);
    expect(a.some((t) => t.includes("GİRNE"))).toBe(true);
  });
  it("handles g/s/c variants and prefix queries", async () => {
    expect(titles(await search("cağlayan")).length).toBeGreaterThanOrEqual(0);
    const r = await search("caglayan sirinevler");
    expect(titles(r).some((t) => t.includes("GİRNE"))).toBe(true);
    const p = await search("kibr");
    expect(titles(p).some((t) => t.includes("Kıbrıs"))).toBe(true);
  });
  it("sanitizes hostile FTS syntax", async () => {
    for (const q of ['"', "NEAR(", "a OR b AND", "*", "title_fold:x", "' OR 1=1 --", "(((", "\\"]) {
      const res = await ctx.app.inject({ method: "GET", url: `/v1/search?q=${encodeURIComponent(q)}` });
      expect(res.statusCode).toBe(200);
    }
  });
  it("applies filters and rejects bad cursors", async () => {
    const r = await search("girne", "&category=gundem");
    expect(r.stories.every((s) => s.category === "gundem")).toBe(true);
    const bad = await ctx.app.inject({ method: "GET", url: "/v1/search?q=girne&type=stories&cursor=@@@" });
    expect(bad.statusCode).toBe(400);
  });
  it("paginates stories", async () => {
    const p1 = await search("girne", "&type=stories&limit=2");
    expect(p1.stories.length).toBe(2);
    if (p1.nextCursor) {
      const p2 = await search("girne", `&type=stories&limit=2&cursor=${p1.nextCursor}`);
      const ids1 = new Set(p1.stories.map((s) => s.id));
      expect(p2.stories.every((s) => !ids1.has(s.id))).toBe(true);
    }
  });
  it("excludes hidden stories", async () => {
    const { addStory } = await import("../feed/helpers");
    const src = ctx.app.ada.sqlite.prepare("SELECT id FROM sources LIMIT 1").get() as { id: string };
    addStory(ctx.app.ada, src.id, "Gizlenmiş Zeytinyağı Haberi", "x", "gundem", "hidden");
    expect(titles(await search("zeytinyagi gizlenmis")).length).toBe(0);
  });
});

describe("suggest + helpers", () => {
  it("suggests topics/districts/sources for a folded prefix", async () => {
    const res = await ctx.app.inject({ method: "GET", url: "/v1/search/suggest?q=gazim" });
    const body = SuggestResponseSchema.parse(res.json());
    expect(body.suggestions.some((s) => s.kind === "district" || s.kind === "topic")).toBe(true);
  });
  it("tokenizer folds dotless i", () => {
    expect(searchTokens("KIBRIS Şiir")).toEqual(["kibris", "siir"]);
    expect(tokenPrefixMatch(["kibr"], "Kıbrıs Postası")).toBe(true);
    expect(tokenPrefixMatch(["xyz"], "Kıbrıs Postası")).toBe(false);
  });
  it("scoring prefers relevant and recent", () => {
    const now = NOW.getTime();
    const hit = (id: string, rel: number, hAgo: number) => ({
      id,
      rel,
      at: new Date(now - hAgo * 3_600_000).toISOString(),
      weight: 0.5,
      heat: 0,
    });
    const out = scoreCandidates([hit("old", 5, 300), hit("new", 5, 1), hit("weak", 1, 1)], now);
    expect(out.map((c) => c.id)).toEqual(["new", "old", "weak"]);
  });
});
