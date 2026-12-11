import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdaDb } from "../../src/db";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { systemClock } from "../../src/lib/time";
import { silentLog } from "../../src/modules/images/deps";
import seoPlugin, {
  buildAtom,
  buildJsonFeed,
  buildRss,
  buildSitemapIndexXml,
  buildSitemapXml,
  decideCanonical,
  feedItems,
  fullSweepIndexability,
  indexNowBatch,
  parseFeedScope,
  pingIndexNow,
  refreshIndexability,
  robotsData,
  sitemapDay,
  sitemapIndex,
  sweepIndexability,
  uniqueShortId,
  validateSitemapEntries,
} from "../../src/modules/seo";
import { miniApp } from "../images/helpers";

const KEY = "0123456789abcdef0123456789abcdef";
let db: AdaDb;
let app: FastifyInstance;
const cfg = { ADA_PUBLIC_URL: "https://ada.example", ADA_INDEXNOW_KEY: KEY };
const deps = () => ({ db, config: app.config, clock: systemClock, log: silentLog });

beforeAll(async () => {
  db = await createTestDb();
  seedDemo(db);
  app = await miniApp(db, seoPlugin, cfg);
  void mkdtempSync(join(tmpdir(), "seo-"));
});
afterAll(async () => {
  await app.close();
});

describe("sitemaps", () => {
  it("builds an index with valid, absolute entries and per-day files within protocol limits", () => {
    const items = sitemapIndex(deps());
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) {
      expect(i.loc.startsWith("https://ada.example/")).toBe(true);
      expect(Number.isNaN(Date.parse(i.lastmod))).toBe(false);
    }
    const xml = buildSitemapIndexXml(items);
    expect(xml).toContain("<sitemapindex");
    const first = items.find((i) => /articles/.test(i.loc));
    expect(first).toBeTruthy();
  });
  it("validateSitemapEntries flags relative URLs and over-limit lists", () => {
    const e = { loc: "/rel", lastmod: "2026-11-26T00:00:00.000Z" };
    expect(validateSitemapEntries([e as never]).length).toBeGreaterThan(0);
    const ok = { loc: "https://ada.example/a", lastmod: "2026-11-26T00:00:00.000Z" };
    expect(validateSitemapEntries([ok as never])).toEqual([]);
    expect(validateSitemapEntries([ok, ok] as never[], 1).length).toBeGreaterThan(0);
  });
  it("escapes XML special characters", () => {
    const xml = buildSitemapXml([
      { loc: "https://ada.example/a?x=1&y=<2>", lastmod: "2026-11-26T00:00:00.000Z" } as never,
    ]);
    expect(xml).toContain("&amp;y=&lt;2&gt;");
  });
  it("routes serve index and news xml, 404 on junk", async () => {
    const idx = await app.inject("/v1/seo/sitemaps/index.xml");
    expect(idx.statusCode).toBe(200);
    expect(idx.headers["content-type"]).toContain("application/xml");
    expect((await app.inject("/v1/seo/sitemaps/index.json")).json().items.length).toBeGreaterThan(0);
    expect((await app.inject("/v1/seo/sitemaps/bogus.xml")).statusCode).toBe(404);
    expect((await app.inject("/v1/seo/sitemaps/articles-20990101.xml")).statusCode).toBe(404);
    // news.xml is declared in robots.txt: even a quiet 48 h answers 200 with a valid urlset
    const news = await app.inject("/v1/seo/sitemaps/news.xml");
    expect(news.statusCode).toBe(200);
    expect(news.body).toContain("<urlset");
    const day = sitemapDay(deps(), "articles", "20261126");
    if (day.length) {
      const r = await app.inject("/v1/seo/sitemaps/articles-20261126.xml");
      expect(r.statusCode).toBe(200);
      expect(r.body).toContain("<urlset");
    }
  });
});

describe("feeds", () => {
  it("parses scopes and builds valid RSS, Atom and JSON Feed", () => {
    const scope = parseFeedScope("all");
    expect(scope).toBeTruthy();
    const items = feedItems(deps(), scope as never, 20);
    expect(items.length).toBeGreaterThan(0);
    const meta = {
      title: "Ada",
      description: "d",
      link: "https://ada.example/",
      self: "https://ada.example/feed.xml",
      updated: "2026-11-26T09:00:00.000Z",
      language: "tr",
    } as never;
    expect(buildRss(meta, items)).toContain("<rss");
    expect(buildAtom(meta, items)).toContain("<feed");
    expect((buildJsonFeed(meta, items) as { version: string }).version).toContain("jsonfeed.org");
  });
  it("routes return the three formats", async () => {
    for (const [f, t] of [
      ["all.rss", "rss"],
      ["all.atom", "atom"],
      ["all.json", "feed+json"],
    ] as const) {
      const r = await app.inject(`/v1/seo/feeds/${f}`);
      expect(r.statusCode, f).toBe(200);
      expect(r.headers["content-type"]).toContain(t);
    }
    expect((await app.inject("/v1/seo/feeds/nope.rss")).statusCode).toBe(404);
  });
});

describe("robots, policy, indexnow key", () => {
  it("serves robots data, policy and key file only for the right key", async () => {
    expect((await app.inject("/v1/seo/robots.txt")).body).toMatch(/Sitemap:/i);
    expect((await app.inject("/v1/seo/policy")).json().version).toBe(1);
    expect((await app.inject(`/v1/seo/indexnow/${KEY}.txt`)).body).toBe(KEY);
    expect((await app.inject("/v1/seo/indexnow/wrong.txt")).statusCode).toBe(404);
  });
});

describe("page decisions", () => {
  it("check/block/resolve agree and gone items answer 410", async () => {
    const a = db.sqlite
      .prepare("SELECT id, short_id, slug, category FROM articles WHERE state='visible' LIMIT 1")
      .get() as { id: string; short_id: string; slug: string; category: string };
    const chk = await app.inject(`/v1/seo/check/article/${a.short_id}`);
    expect(chk.statusCode).toBe(200);
    const block = await app.inject(`/v1/seo/block/article/${a.short_id}`);
    expect(block.statusCode).toBe(200);
    expect(block.json().robots).toBe(chk.json().robots);
    const ok = (
      await app.inject(`/v1/seo/resolve/article/${a.slug}-${a.short_id}?category=${a.category}`)
    ).json();
    expect(ok.action).toBe("ok");
    const bad = (
      await app.inject(`/v1/seo/resolve/article/wrong-slug-${a.short_id}?category=${a.category}`)
    ).json();
    expect(bad.action).toBe("redirect");
    expect(bad.status).toBe(301);
    expect((await app.inject("/v1/seo/resolve/article/zzz-zzzzzzzz")).json().action).toBe("not_found");
    db.sqlite.prepare("UPDATE articles SET state='hidden' WHERE id=?").run(a.id);
    expect((await app.inject(`/v1/seo/block/article/${a.short_id}`)).statusCode).toBe(410);
    expect(decideCanonical(deps(), "article", { segment: `${a.slug}-${a.short_id}` }).action).toBe("gone");
    db.sqlite.prepare("UPDATE articles SET state='visible' WHERE id=?").run(a.id);
  });
  it("uniqueShortId yields unused 8-char ids", () => {
    const s = uniqueShortId(deps(), "articles");
    expect(s).toMatch(/^[0-9a-z]{8}$/);
  });
});

describe("IndexNow", () => {
  it("dry-runs without a key and filters foreign hosts", async () => {
    const r = await pingIndexNow(
      { config: { ...app.config, ADA_INDEXNOW_KEY: undefined } as never, log: silentLog },
      ["https://ada.example/a", "https://evil.example/b"],
    );
    expect(r).toEqual({ mode: "dry-run", submitted: 1 });
  });
  it("posts to the transport with key + keyLocation, and batches idempotently", async () => {
    const calls: Array<{ urlList: string[]; key: string; keyLocation: string }> = [];
    const transport = async (_u: string, body: never) => {
      calls.push(body);
      return { status: 200 };
    };
    refreshIndexability(deps());
    const first = await indexNowBatch(deps(), { transport: transport as never });
    expect(first.failed).toBe(false);
    const n = calls.length;
    const second = await indexNowBatch(deps(), { transport: transport as never });
    expect(second.announced).toBe(0);
    expect(calls.length).toBe(n);
    for (const c of calls) {
      expect(c.key).toBe(KEY);
      expect(c.keyLocation).toBe(`https://ada.example/${KEY}.txt`);
      expect(c.urlList.every((u) => u.startsWith("https://ada.example/"))).toBe(true);
    }
  });
  it("keeps URLs pending when the ping fails, then retries them", async () => {
    const row = db.sqlite.prepare("SELECT id FROM stories WHERE indexable = 1 LIMIT 1").get() as
      | { id: string }
      | undefined;
    expect(row).toBeTruthy();
    db.sqlite
      .prepare("UPDATE stories SET updated_at = ? WHERE id = ?")
      .run(new Date(Date.now() + 60_000).toISOString(), row?.id);
    const bad = async () => {
      throw new Error("boom");
    };
    const r = await indexNowBatch(deps(), { transport: bad as never });
    expect(r.failed).toBe(true);
    const sent: string[][] = [];
    const ok = async (_u: string, b: { urlList: string[] }) => {
      sent.push(b.urlList);
      return { status: 202 };
    };
    const r2 = await indexNowBatch(deps(), { transport: ok as never });
    expect(r2.failed).toBe(false);
    expect(sent.flat().length).toBeGreaterThan(0);
  });
});

describe("sitemap XML schema order", () => {
  it("emits image children in schema order (loc, caption, title)", () => {
    const xml = buildSitemapXml([
      {
        loc: "https://ada.example/a",
        lastmod: "2026-11-26T00:00:00.000Z",
        images: [{ loc: "https://ada.example/i.webp", title: "T", caption: "C" }],
      } as never,
    ]);
    expect(xml.indexOf("<image:caption>")).toBeGreaterThan(xml.indexOf("<image:loc>"));
    expect(xml.indexOf("<image:caption>")).toBeLessThan(xml.indexOf("<image:title>"));
  });
});

describe("indexability sweep", () => {
  it("repairs a stale `indexable` flag even when updated_at did not change", () => {
    const sq = db.sqlite;
    const row = sq.prepare("SELECT id, updated_at FROM stories WHERE indexable = 1 LIMIT 1").get() as {
      id: string;
      updated_at: string;
    };
    // facts changed behind our back: flag says noindex though the live decision is index
    sq.prepare("UPDATE stories SET indexable = 0 WHERE id = ?").run(row.id);
    let fixed = false;
    for (let i = 0; i < 20 && !fixed; i++) {
      const r = sweepIndexability(deps(), { limit: 50 });
      fixed = r.changes.some((c) => c.id === row.id && c.to === true);
      if (r.checked === 0) break;
    }
    expect(fixed).toBe(true);
    const after = sq.prepare("SELECT indexable, updated_at FROM stories WHERE id = ?").get(row.id) as {
      indexable: number;
      updated_at: string;
    };
    expect(after.indexable).toBe(1);
    expect(after.updated_at).toBe(row.updated_at);
  });
});

describe("boot sweep", () => {
  it("fixes a stale flag in one call, whatever the rotating cursor said", () => {
    const sq = db.sqlite;
    const row = sq.prepare("SELECT id FROM stories WHERE indexable = 1 LIMIT 1").get() as { id: string };
    sq.prepare("UPDATE stories SET indexable = 0 WHERE id = ?").run(row.id);
    const r = fullSweepIndexability(deps(), { limit: 25 });
    expect(r.changes.some((c) => c.id === row.id && c.to === true)).toBe(true);
    const after = sq.prepare("SELECT indexable FROM stories WHERE id = ?").get(row.id) as {
      indexable: number;
    };
    expect(after.indexable).toBe(1);
  });
});

describe("feed self links", () => {
  it("point at the public /feed/<scope>.<ext> path (not a 404 path)", async () => {
    const rss = await app.inject({ method: "GET", url: "/v1/seo/feeds/all.rss" });
    expect(rss.body).toContain('href="https://ada.example/feed/all.rss" rel="self"');
    const atom = await app.inject({ method: "GET", url: "/v1/seo/feeds/gundem.atom" });
    expect(atom.body).toContain("<id>https://ada.example/feed/gundem.atom</id>");
    const json = await app.inject({ method: "GET", url: "/v1/seo/feeds/all.json" });
    expect(JSON.parse(json.body).feed_url).toBe("https://ada.example/feed/all.json");
  });
});

describe("robots AI crawler policy", () => {
  it("allows AI search bots with the same disallows and blocks training crawlers", () => {
    const r = robotsData({ ADA_PUBLIC_URL: "https://ada.example", ADA_INDEXNOW_KEY: undefined });
    const star = r.rules.find((x) => x.userAgent === "*");
    const oai = r.rules.find((x) => x.userAgent === "OAI-SearchBot");
    expect(oai?.allow).toContain("/");
    expect(oai?.disallow).toEqual(star?.disallow);
    for (const bot of ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot"])
      expect(r.rules.find((x) => x.userAgent === bot)?.disallow).toEqual(["/"]);
    expect(r.text).toContain("User-agent: GPTBot\nDisallow: /\n");
    expect(r.text).not.toMatch(/User-agent: Googlebot/);
    expect(r.text).toContain("Sitemap: https://ada.example/sitemaps/news.xml");
  });
});
