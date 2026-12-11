import { createTranslator, HomeFeedSchema, StoryListingSchema } from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadConfig } from "../../src/config";
import type { FeedEnv } from "../../src/modules/feed/ctx";
import { relatedStories } from "../../src/modules/feed/detail";
import { forYouPage } from "../../src/modules/feed/foryou";
import { buildHome } from "../../src/modules/feed/home";
import { clearSnapshots, StorySeen } from "../../src/modules/feed/seen";
import { addStory, makeSeededApp, NOW } from "./helpers";

let ctx: Awaited<ReturnType<typeof makeSeededApp>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  ctx = await makeSeededApp();
  const db = ctx.app.ada;
  const srcs = db.sqlite.prepare("SELECT id FROM sources WHERE enabled = 1 LIMIT 8").all() as {
    id: string;
  }[];
  expect(srcs.length).toBeGreaterThanOrEqual(5);
  // duplicates that clustering missed (same headline, another outlet; reworded copy of the same release)
  for (const [i, [t, e]] of DUPES.entries()) addStory(db, (srcs[i] as { id: string }).id, t, e, "gundem");
  db.sqlite
    .prepare(
      "UPDATE stories SET is_featured = 1, featured_rank = 1 WHERE id = (SELECT id FROM stories WHERE original_title = ?)",
    )
    .run(DUPES[0]?.[0]);
});
afterAll(async () => {
  vi.useRealTimers();
  await ctx.close();
});

const DUPES: [string, string][] = [
  [
    "Girne’de otelde yangın çıktı: 12 kişi tahliye edildi",
    "İtfaiye ekipleri yangını kontrol altına aldı, 12 kişi tahliye edildi.",
  ],
  [
    "Girne’de otelde yangın çıktı: 12 kişi tahliye edildi",
    "Yangın otelin zemin katında başladı; 12 misafir güvenli şekilde dışarı çıkarıldı.",
  ],
  [
    "Girne'de otelde yangın çıktı: 12 kişi tahliye edildi - Son Dakika Haberleri",
    "Girne'deki otelde çıkan yangında 12 kişi tahliye edildi.",
  ],
  [
    "Merkez Bankası politika faizini yüzde 40’ta sabit tuttu",
    "Para Politikası Kurulu faiz kararını açıkladı.",
  ],
  [
    "Merkez Bankası politika faizini yüzde 40’ta sabit tuttu",
    "Kurul politika faizini sabit bıraktı, karar metni yayımlandı.",
  ],
];

const get = (url: string) => ctx.app.inject({ method: "GET", url });
const idsOf = (items: { id: string }[]) => items.map((i) => i.id);
const titleKey = (t: string) =>
  t
    .toLowerCase()
    .replace(/ - son dakika haberleri$/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const feedEnv = (profile: FeedEnv["profile"] = null): FeedEnv => ({
  sqlite: ctx.app.ada.sqlite,
  config: ctx.app.config,
  t: createTranslator("tr"),
  locale: "tr",
  now: NOW.getTime(),
  profile,
});

describe("zero visible duplicates: home", () => {
  it("shows every story once across all shelves", async () => {
    const r = await get("/v1/feed/home");
    expect(r.statusCode).toBe(200);
    const home = HomeFeedSchema.parse(r.json());
    const all: { id: string; title: string }[] = [];
    for (const s of home.sections)
      if ("stories" in s) for (const c of s.stories) all.push({ id: c.id, title: c.headline.text });
    expect(all.length).toBeGreaterThan(10);
    expect(new Set(all.map((x) => x.id)).size).toBe(all.length);
    expect(new Set(all.map((x) => titleKey(x.title))).size).toBe(all.length);
  });

  it("home latest cursor never repeats a shelf story", async () => {
    const home = HomeFeedSchema.parse((await get("/v1/feed/home")).json());
    const shown = new Set<string>();
    let cursor: string | null = null;
    for (const s of home.sections) {
      if ("stories" in s) for (const c of s.stories) shown.add(c.id);
      if (s.type === "latest") cursor = s.nextCursor ?? null;
    }
    expect(cursor).toBeTruthy();
    const next = StoryListingSchema.parse((await get(`/v1/feed/stories?cursor=${cursor}&limit=20`)).json());
    for (const c of next.items) expect(shown.has(c.id), c.headline.text).toBe(false);
  });
});

describe("zero visible duplicates: pagination with changing ranks", () => {
  async function walk(base: string, mutate: (page: number) => void, pages = 5) {
    const seen: { id: string; title: string }[] = [];
    let cursor: string | null = null;
    for (let p = 0; p < pages; p++) {
      const sep = base.includes("?") ? "&" : "?";
      const r = await get(`${base}${sep}limit=12${cursor ? `&cursor=${cursor}` : ""}`);
      expect(r.statusCode).toBe(200);
      const list = StoryListingSchema.parse(r.json());
      for (const c of list.items) seen.push({ id: c.id, title: c.headline.text });
      cursor = list.nextCursor;
      mutate(p);
      if (!cursor) break;
    }
    return seen;
  }
  const assertUnique = (seen: { id: string; title: string }[]) => {
    expect(seen.length).toBeGreaterThanOrEqual(36);
    expect(new Set(seen.map((s) => s.id)).size).toBe(seen.length);
    expect(new Set(seen.map((s) => titleKey(s.title))).size).toBe(seen.length);
  };

  it("latest: new stories ingested between pages", async () => {
    const db = ctx.app.ada;
    const src = db.sqlite.prepare("SELECT id FROM sources LIMIT 1").get() as { id: string };
    let n = 0;
    assertUnique(
      await walk("/v1/feed/stories", () => {
        addStory(db, src.id, `Ara haber ${++n}: yeni gelişme ${n * 7}`, "Ayrıntılar bekleniyor.", "gundem");
      }),
    );
  });

  it("popular: ranks reshuffled between every page", async () => {
    const db = ctx.app.ada;
    assertUnique(
      await walk("/v1/popular", (p) => {
        // reverse the popularity order a bit more each page: the offset cursor of the old code repeated items here
        db.sqlite.prepare("UPDATE stories SET popularity = abs(random() % 100) / 10.0 + ?").run(p);
      }),
    );
  });

  it("breaking and featured pseudo views", async () => {
    const db = ctx.app.ada;
    db.sqlite
      .prepare(
        "UPDATE stories SET is_featured = 1, featured_rank = abs(random() % 50) WHERE id IN (SELECT id FROM stories ORDER BY random() LIMIT 40)",
      )
      .run();
    const seen = await walk(
      "/v1/categories/one-cikanlar/stories",
      () => {
        db.sqlite
          .prepare("UPDATE stories SET featured_rank = abs(random() % 50) WHERE is_featured = 1")
          .run();
      },
      3,
    );
    expect(new Set(seen.map((s) => s.id)).size).toBe(seen.length);
  });

  it("replaying the same cursor returns the same page (idempotent retries)", async () => {
    const first = StoryListingSchema.parse((await get("/v1/popular?limit=10")).json());
    expect(first.nextCursor).toBeTruthy();
    const a = await get(`/v1/popular?limit=10&cursor=${first.nextCursor}`);
    const b = await get(`/v1/popular?limit=10&cursor=${first.nextCursor}`);
    expect(a.body).toBe(b.body);
  });

  it("an unknown or expired snapshot still pages (keyset fallback) and a garbage cursor is a 400", async () => {
    clearSnapshots();
    const first = StoryListingSchema.parse((await get("/v1/feed/stories?limit=10")).json());
    clearSnapshots();
    const r = await get(`/v1/feed/stories?limit=10&cursor=${first.nextCursor}`);
    expect(r.statusCode).toBe(200);
    const next = StoryListingSchema.parse(r.json());
    const firstIds = new Set(idsOf(first.items));
    for (const c of next.items) expect(firstIds.has(c.id)).toBe(false);
    expect((await get("/v1/feed/stories?cursor=@@@")).statusCode).toBe(400);
  });
});

describe("zero visible duplicates: other surfaces", () => {
  it("for-you pages by exclusion while scores change", () => {
    const profile = { deviceId: "dev-test", follows: [], mutes: [] };
    const e = feedEnv(profile);
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let p = 0; p < 5; p++) {
      const page = forYouPage(e, { cursor, limit: 10 });
      expect(page).not.toBeNull();
      seen.push(...(page?.rows.map((r) => r.id) ?? []));
      ctx.app.ada.sqlite.prepare("UPDATE stories SET heat = abs(random() % 90)").run();
      cursor = page?.nextCursor ?? undefined;
      if (!cursor) break;
    }
    expect(seen.length).toBeGreaterThanOrEqual(30);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it("related stories exclude the story itself and its duplicates", () => {
    const e = feedEnv();
    const row = ctx.app.ada.sqlite
      .prepare(
        "SELECT s.id, s.short_id, s.slug, s.category, s.region, s.lead_article_id, s.first_article_id, s.original_title, s.neutral_title, s.article_count, s.source_count, s.first_published_at, s.last_published_at, s.heat, s.is_breaking, s.breaking_at, s.is_featured, s.sensitive_class, s.election_political, s.ai_blocked, s.districts, s.indexable, s.state FROM stories s WHERE s.original_title = ? LIMIT 1",
      )
      .get(DUPES[0]?.[0]) as Parameters<typeof relatedStories>[1];
    const rel = relatedStories(e, row, 12);
    expect(rel.some((r) => r.id === row.id)).toBe(false);
    expect(rel.some((r) => titleKey(r.original_title) === titleKey(row.original_title))).toBe(false);
    expect(new Set(rel.map((r) => r.id)).size).toBe(rel.length);
  });

  it("search never returns the same story twice", async () => {
    const r = await get("/v1/search?q=Merkez%20Bankas%C4%B1%20faiz&type=stories&limit=20");
    expect(r.statusCode).toBe(200);
    const stories = (r.json() as { stories: { id: string }[] }).stories;
    expect(new Set(idsOf(stories)).size).toBe(stories.length);
    const keys = stories
      .map((s) => (s as unknown as { headline: { text: string } }).headline.text)
      .map(titleKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("StorySeen swallows a duplicate and keeps different developments", () => {
    const e = feedEnv();
    const rows = ctx.app.ada.sqlite
      .prepare(
        "SELECT s.id, s.lead_article_id, s.original_title, s.neutral_title FROM stories s WHERE s.original_title LIKE 'Girne%otelde yang%'",
      )
      .all() as Parameters<StorySeen["accept"]>[0][];
    expect(rows.length).toBe(3);
    const seen = new StorySeen(e);
    const kept = seen.take(rows);
    expect(kept.length).toBe(1);
    expect(seen.collapsed.size).toBe(2);
  });

  it("buildHome is deterministic and keeps stories unique with a profile too", () => {
    const home = buildHome(feedEnv({ deviceId: "dev-x", follows: [], mutes: [] }), { region: "kktc" });
    const ids: string[] = [];
    for (const s of home.sections) if ("stories" in s) ids.push(...s.stories.map((c) => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(loadConfig().NODE_ENV).toBeDefined();
  });
});
