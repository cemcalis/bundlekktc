import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addStory, makeSeededApp, NOW } from "./helpers";

let ctx: Awaited<ReturnType<typeof makeSeededApp>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  ctx = await makeSeededApp();
});
afterAll(async () => {
  vi.useRealTimers();
  await ctx.close();
});

const sqlite = () => ctx.app.ada.sqlite;
const sourceId = () => (sqlite().prepare("SELECT id FROM sources LIMIT 1").get() as { id: string }).id;
const addImage = (aid: string, url: string, w: number | null, h: number | null, primary = false) =>
  sqlite()
    .prepare(
      `INSERT INTO article_images (id, article_id, kind, original_url, width, height, allowed, is_primary, created_at)
       VALUES (?, ?, 'feed', ?, ?, ?, 1, ?, ?)`,
    )
    .run(`img${Math.random().toString(36).slice(2, 12)}`, aid, url, w, h, primary ? 1 : 0, NOW.toISOString());
const shortIdOf = (sid: string) =>
  (sqlite().prepare("SELECT short_id FROM stories WHERE id = ?").get(sid) as { short_id: string }).short_id;
const card = async (sid: string) => {
  const r = await ctx.app.inject({ method: "GET", url: `/v1/stories/${shortIdOf(sid)}` });
  expect(r.statusCode).toBe(200);
  return r.json() as {
    image: { src: string; width: number | null } | null;
    headline: { text: string };
    teaser: string;
  };
};

describe("hero image quality gate", () => {
  it("treats a file attached to three different stories as a generic placeholder", async () => {
    const url = "https://img.example.test/uploads/ortak-gorsel.jpg";
    const ids = [1, 2, 3].map((n) => {
      const s = addStory(ctx.app.ada, sourceId(), `Hero test ortak ${n}`, "Metin", "gundem");
      addImage(s.aid, `${url}?w=${n}`, 1280, 720);
      return s;
    });
    // the generic set is cached per database for a few minutes: the first read here builds it with the data above
    const first = ids[0];
    if (!first) throw new Error("no story");
    expect((await card(first.sid)).image).toBeNull();
  });

  it("never uses a logo-named, tiny or extreme-aspect image; falls back to the typographic card", async () => {
    const { sid, aid } = addStory(ctx.app.ada, sourceId(), "Hero test yalnızca logo", "Metin", "gundem");
    addImage(aid, "https://img.example.test/uploads/kurum-logosu.png", 900, 900, true);
    addImage(aid, "https://img.example.test/uploads/kucuk.jpg", 200, 120);
    addImage(aid, "https://img.example.test/uploads/serit.jpg", 1600, 300);
    expect((await card(sid)).image).toBeNull();
  });

  it("skips the rejected lead image and takes the next acceptable photo of the story", async () => {
    const { sid, aid } = addStory(ctx.app.ada, sourceId(), "Hero test ikinci foto", "Metin", "gundem");
    addImage(aid, "https://img.example.test/uploads/amblem.png", 900, 900, true);
    addImage(aid, "https://img.example.test/uploads/gercek-foto.jpg", 1280, 720);
    const c = await card(sid);
    expect(c.image).not.toBeNull();
    const row = sqlite()
      .prepare("SELECT original_url FROM article_images WHERE id = ?")
      .get(/\/v1\/img\/([^/]+)\//.exec(c.image?.src ?? "")?.[1]) as { original_url: string };
    expect(row.original_url).toBe("https://img.example.test/uploads/gercek-foto.jpg");
  });
});

describe("headline and teaser on the card", () => {
  it("opens the teaser with the news, not with generic source attribution", async () => {
    const { sid } = addStory(
      ctx.app.ada,
      sourceId(),
      "Teaser test başlığı farklı bir cümle",
      "Habertürk ve Sözcü haberlerine göre: Bakanlık yeni düzenlemeyi açıkladı. Ayrıntılar yarın belli olacak.",
      "gundem",
    );
    const c = await card(sid);
    expect(c.teaser.startsWith("Bakanlık yeni düzenlemeyi")).toBe(true);
    expect(c.teaser).not.toMatch(/haberlerine göre/);
  });
});
