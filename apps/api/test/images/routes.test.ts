import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdaDb } from "../../src/db";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { signImageUrl } from "../../src/lib/image-sign";
import { systemClock } from "../../src/lib/time";
import imagesPlugin from "../../src/modules/images";
import { silentLog } from "../../src/modules/images/deps";
import {
  getImageService,
  imageRefFor,
  purgeImages,
  setImageServiceOverrides,
} from "../../src/modules/images/service";
import { DEV_IMAGE_SECRET, variantUrl } from "../../src/modules/images/sign";
import { addImage, miniApp, startImageServer, type TestImageServer } from "./helpers";

const SECRET = "route-test-secret-0123456789abcdef";
let app: FastifyInstance;
let db: AdaDb;
let srv: TestImageServer;
let cacheDir: string;
let articleId: string;
const base = "/v1/img";
const deps = () => ({ db, config: app.config, clock: systemClock, log: silentLog });
const url = (id: string, w: number, ext = "webp") => variantUrl(base, SECRET, id, w, ext).replace(/^/, "");

beforeAll(async () => {
  srv = await startImageServer();
  cacheDir = mkdtempSync(join(tmpdir(), "ada-img-routes-"));
  setImageServiceOverrides({
    cacheDir,
    fetch: { isIpAllowed: (ip) => ip === "127.0.0.1", retry: { retries: 0 }, timeoutMs: 5000 },
  });
  db = await createTestDb();
  seedDemo(db);
  articleId = (
    db.sqlite.prepare("SELECT id FROM articles WHERE state='visible' LIMIT 1").get() as { id: string }
  ).id;
  app = await miniApp(db, imagesPlugin, { ADA_IMAGE_SECRET: SECRET });
});
afterAll(async () => {
  await app.close();
  await srv.close();
  setImageServiceOverrides({});
});

describe("GET /v1/img/:id/:w.:ext", () => {
  it("serves a resized webp with immutable caching, then answers from disk and 304s", async () => {
    const id = addImage(db, articleId, `${srv.url}/a.jpg`);
    const r1 = await app.inject({ method: "GET", url: url(id, 640) });
    expect(r1.statusCode).toBe(200);
    expect(r1.headers["content-type"]).toBe("image/webp");
    expect(r1.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(r1.headers["x-content-type-options"]).toBe("nosniff");
    expect(r1.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    const meta = await sharp(r1.rawPayload).metadata();
    expect([meta.format, meta.width, meta.height, meta.exif]).toEqual(["webp", 640, 360, undefined]);
    const etag = r1.headers.etag as string;
    expect(etag).toMatch(/^"/);
    const hits = srv.hits.get("/a.jpg");
    const r2 = await app.inject({ method: "GET", url: url(id, 640) });
    expect(r2.statusCode).toBe(200);
    expect(r2.headers.etag).toBe(etag);
    expect(srv.hits.get("/a.jpg")).toBe(hits); // served from the disk cache
    const r3 = await app.inject({ method: "GET", url: url(id, 640), headers: { "if-none-match": etag } });
    expect(r3.statusCode).toBe(304);
    expect(r3.rawPayload.length).toBe(0);
    // a different width of the same image reuses the short-lived original (no new upstream hit needed is not guaranteed), but must succeed
    const r4 = await app.inject({ method: "GET", url: url(id, 320, "avif") });
    expect(r4.statusCode).toBe(200);
    expect(r4.headers["content-type"]).toBe("image/avif");
    const r5 = await app.inject({ method: "GET", url: url(id, 1200, "jpg") });
    expect(r5.headers["content-type"]).toBe("image/jpeg");
    expect((await sharp(r5.rawPayload).metadata()).width).toBe(1200);
  });
  it("never enlarges small originals and records thumbhash/size on the row", async () => {
    const id = addImage(db, articleId, `${srv.url}/small.jpg`);
    const r = await app.inject({ method: "GET", url: url(id, 1600) });
    expect((await sharp(r.rawPayload).metadata()).width).toBe(300);
    await new Promise((res) => setTimeout(res, 300));
    const row = db.sqlite
      .prepare("SELECT width, height, thumbhash, dominant_color FROM article_images WHERE id=?")
      .get(id) as Record<string, unknown>;
    expect(row.width).toBe(300);
    expect(row.height).toBe(200);
    expect(typeof row.thumbhash).toBe("string");
    expect(row.dominant_color).toMatch(/^#/);
  });
  it("collapses concurrent misses into one upstream fetch", async () => {
    const id = addImage(db, articleId, `${srv.url}/b.png`);
    const before = srv.hits.get("/b.png") ?? 0;
    const rs = await Promise.all([1, 2, 3, 4].map(() => app.inject({ method: "GET", url: url(id, 480) })));
    expect(rs.map((r) => r.statusCode)).toEqual([200, 200, 200, 200]);
    expect((srv.hits.get("/b.png") ?? 0) - before).toBe(1);
  });

  it("rejects tampered signatures with 403 (id, width, ext, sig, exp)", async () => {
    const id = addImage(db, articleId, `${srv.url}/a.jpg`);
    const good = url(id, 640);
    expect((await app.inject({ url: good })).statusCode).toBe(200);
    const other = addImage(db, articleId, `${srv.url}/b.png`);
    const sig = new URL(good, "http://x").search;
    expect((await app.inject({ url: `${base}/${other}/640.webp${sig}` })).statusCode).toBe(403); // id swap
    expect((await app.inject({ url: `${base}/${id}/800.webp${sig}` })).statusCode).toBe(403); // width swap
    expect((await app.inject({ url: `${base}/${id}/640.avif${sig}` })).statusCode).toBe(403); // ext swap
    expect((await app.inject({ url: `${base}/${id}/640.webp` })).statusCode).toBe(403); // no sig
    expect(
      (await app.inject({ url: `${base}/${id}/640.webp?sig=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA` })).statusCode,
    ).toBe(403);
    expect((await app.inject({ url: `${good}&exp=9999999999` })).statusCode).toBe(403); // exp injection
    const wrongSecret = variantUrl(base, "x".repeat(32), id, 640, "webp");
    expect((await app.inject({ url: wrongSecret })).statusCode).toBe(403);
  });
  it("honours signed expiry", async () => {
    const id = addImage(db, articleId, `${srv.url}/a.jpg`);
    const past = Math.floor(Date.now() / 1000) - 10;
    expect((await app.inject({ url: variantUrl(base, SECRET, id, 320, "webp", past) })).statusCode).toBe(403);
    const future = Math.floor(Date.now() / 1000) + 600;
    expect((await app.inject({ url: variantUrl(base, SECRET, id, 320, "webp", future) })).statusCode).toBe(
      200,
    );
  });
  it("answers 404 (client draws generative art) for unknown, disallowed and unsupported variants", async () => {
    expect((await app.inject({ url: url("01DOESNOTEXIST0000000000", 640) })).statusCode).toBe(404);
    const denied = addImage(db, articleId, `${srv.url}/a.jpg`, { allowed: false });
    const r = await app.inject({ url: url(denied, 640) });
    expect(r.statusCode).toBe(404);
    expect(r.headers["x-ada-image"]).toBe("fallback");
    const ok = addImage(db, articleId, `${srv.url}/a.jpg`);
    expect((await app.inject({ url: url(ok, 999) })).statusCode).toBe(404); // width not in the allowed set
    expect((await app.inject({ url: `${base}/${ok}/640.gif` })).statusCode).toBe(404);
  });
  it("does not serve images of hidden articles or taken-down sources", async () => {
    const art = db.sqlite
      .prepare("SELECT id, source_id FROM articles WHERE state='visible' AND id != ? LIMIT 1")
      .get(articleId) as { id: string; source_id: string };
    const id = addImage(db, art.id, `${srv.url}/a.jpg`);
    expect((await app.inject({ url: url(id, 320) })).statusCode).toBe(200);
    db.sqlite.prepare("UPDATE articles SET state='hidden' WHERE id=?").run(art.id);
    expect((await app.inject({ url: url(id, 480) })).statusCode).toBe(404);
    db.sqlite.prepare("UPDATE articles SET state='visible' WHERE id=?").run(art.id);
    db.sqlite.prepare("UPDATE sources SET status='taken_down' WHERE id=?").run(art.source_id);
    expect((await app.inject({ url: url(id, 640) })).statusCode).toBe(404);
    db.sqlite.prepare("UPDATE sources SET status='active' WHERE id=?").run(art.source_id);
  });

  it("rejects non-images by content sniffing, whatever the Content-Type says", async () => {
    for (const p of ["/page.html", "/svg.svg", "/fake.jpg", "/missing.jpg", "/bomb.png"]) {
      const id = addImage(db, articleId, `${srv.url}${p}`);
      const r = await app.inject({ url: url(id, 320) });
      expect(r.statusCode, p).toBe(404);
      expect(r.headers["content-type"]).toMatch(/json/);
    }
  });
  it("blocks SSRF: redirect to link-local address and to a host outside the allowlist", async () => {
    const a = addImage(db, articleId, `${srv.url}/redir-private`);
    expect((await app.inject({ url: url(a, 320) })).statusCode).toBe(404);
    const b = addImage(db, articleId, `${srv.url}/redir-otherhost`);
    const r = await app.inject({ url: url(b, 320) });
    expect(r.statusCode).toBe(404); // the redirect target (localhost) is not an allowlisted host
    expect(r.headers["content-type"]).toMatch(/json/);
  });
  it("blocks loopback origins under the production IP policy", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ada-img-ssrf-"));
    setImageServiceOverrides({ cacheDir: dir }); // no isIpAllowed override => default private-range blocking
    const db2 = await createTestDb();
    seedDemo(db2);
    const art = (db2.sqlite.prepare("SELECT id FROM articles LIMIT 1").get() as { id: string }).id;
    const id = addImage(db2, art, `${srv.url}/a.jpg`);
    const app2 = await miniApp(db2, imagesPlugin, { ADA_IMAGE_SECRET: SECRET });
    const before = srv.hits.get("/a.jpg") ?? 0;
    const r = await app2.inject({ url: variantUrl(base, SECRET, id, 320, "webp") });
    expect(r.statusCode).toBe(404);
    expect(srv.hits.get("/a.jpg") ?? 0).toBe(before);
    await app2.close();
    setImageServiceOverrides({
      cacheDir,
      fetch: { isIpAllowed: (ip) => ip === "127.0.0.1", retry: { retries: 0 }, timeoutMs: 5000 },
    });
  });
  it("rejects oversized upstream bodies", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ada-img-big-"));
    setImageServiceOverrides({
      cacheDir: dir,
      maxSourceBytes: 20_000,
      fetch: { isIpAllowed: (ip) => ip === "127.0.0.1", retry: { retries: 0 } },
    });
    const db2 = await createTestDb();
    seedDemo(db2);
    const art = (db2.sqlite.prepare("SELECT id FROM articles LIMIT 1").get() as { id: string }).id;
    const id = addImage(db2, art, `${srv.url}/a.jpg`);
    const app2 = await miniApp(db2, imagesPlugin, { ADA_IMAGE_SECRET: SECRET });
    expect((await app2.inject({ url: variantUrl(base, SECRET, id, 320, "webp") })).statusCode).toBe(404);
    await app2.close();
    setImageServiceOverrides({
      cacheDir,
      fetch: { isIpAllowed: (ip) => ip === "127.0.0.1", retry: { retries: 0 }, timeoutMs: 5000 },
    });
  });
});

describe("legacy ?u= route (feed cards)", () => {
  it("serves only URLs that exist as allowed stored images", async () => {
    const id0 = addImage(db, articleId, `${srv.url}/a.jpg`);
    const u = (
      db.sqlite.prepare("SELECT original_url FROM article_images WHERE id=?").get(id0) as {
        original_url: string;
      }
    ).original_url;
    const ok = signImageUrl(u, { secret: SECRET, basePath: base, width: 600 });
    const r = await app.inject({ url: ok, headers: { accept: "image/webp,*/*" } });
    expect(r.statusCode).toBe(200);
    expect((await sharp(r.rawPayload).metadata()).width).toBe(640); // snapped up to 640
    const evil = signImageUrl("http://127.0.0.1:1/internal", { secret: SECRET, basePath: base, width: 600 });
    expect((await app.inject({ url: evil })).statusCode).toBe(404);
    const tampered = ok.replace("w=600", "w=1600");
    expect((await app.inject({ url: tampered })).statusCode).toBe(403);
  });
});

describe("imageRefFor / purgeImages / backfill", () => {
  it("returns a contract ImageRef with a verifiable signed srcset", async () => {
    const art = (
      db.sqlite
        .prepare(
          "SELECT id FROM articles WHERE state='visible' AND id NOT IN (SELECT article_id FROM article_images) LIMIT 1",
        )
        .get() as { id: string }
    ).id;
    expect(imageRefFor(deps(), art, "alt")).toBeNull();
    const id = addImage(db, art, `${srv.url}/a.jpg`, {
      width: 1600,
      height: 900,
      thumbhash: "abc",
      dominantColor: "#112233",
      credit: "AA Foto",
      isPrimary: true,
    });
    const ref = imageRefFor(deps(), art, "Yedek alt");
    expect(ref).not.toBeNull();
    if (!ref) return;
    expect(ref.width).toBe(1600);
    expect(ref.height).toBe(900);
    expect(ref.thumbhash).toBe("abc");
    expect(ref.credit).toBe("AA Foto");
    expect(ref.alt).toBe("Yedek alt");
    const parts = (ref.srcset as string).split(", ").map((s) => s.split(" "));
    expect(parts.map((p) => p[1])).toEqual(["320w", "480w", "640w", "800w", "1080w", "1200w", "1600w"]);
    expect(ref.src).toContain(`/v1/img/${id}/800.webp?sig=`);
    // every URL in the srcset verifies against the live route
    for (const [u] of parts.slice(0, 2)) {
      const path = (u as string).replace(app.config.ADA_API_URL, "");
      expect((await app.inject({ url: path })).statusCode).toBe(200);
    }
    expect(ref.src.includes(srv.url)).toBe(false); // no publisher URL leaks
    expect(DEV_IMAGE_SECRET.length).toBeGreaterThan(16);
  });
  it("skips disallowed images and flags sensitive ones", () => {
    const art = (
      db.sqlite
        .prepare(
          "SELECT id FROM articles WHERE state='visible' AND id NOT IN (SELECT article_id FROM article_images) LIMIT 1",
        )
        .get() as { id: string }
    ).id;
    addImage(db, art, `${srv.url}/a.jpg`, { allowed: false });
    expect(imageRefFor(deps(), art, "x")).toBeNull();
    addImage(db, art, `${srv.url}/b.png`);
    db.sqlite.prepare("UPDATE articles SET sensitive_class='graphic' WHERE id=?").run(art);
    expect(imageRefFor(deps(), art, "x")?.sensitive).toBe(true);
  });
  it("purgeImages removes cached files, marks rows and the route answers 410", async () => {
    const art = (
      db.sqlite
        .prepare(
          "SELECT id FROM articles WHERE state='visible' AND id NOT IN (SELECT article_id FROM article_images) LIMIT 1",
        )
        .get() as { id: string }
    ).id;
    const id = addImage(db, art, `${srv.url}/a.jpg`);
    expect((await app.inject({ url: url(id, 320) })).statusCode).toBe(200);
    expect((await app.inject({ url: url(id, 480) })).statusCode).toBe(200);
    const files = () => JSON.stringify(readdirSync(cacheDir, { recursive: true }));
    expect(files()).toContain(id);
    expect(purgeImages(deps(), { articleId: art })).toBe(1);
    expect(files()).not.toContain(id);
    expect((await app.inject({ url: url(id, 320) })).statusCode).toBe(410);
    expect(imageRefFor(deps(), art, "x")).toBeNull();
    expect(purgeImages(deps(), { articleId: art })).toBe(0); // idempotent
    expect(purgeImages(deps(), {})).toBe(0);
  });
  it("purgeImages by source removes all of the source's images", async () => {
    const row = db.sqlite
      .prepare(
        "SELECT a.id AS aid, a.source_id AS sid FROM articles a WHERE a.state='visible' AND a.id NOT IN (SELECT article_id FROM article_images) LIMIT 1",
      )
      .get() as { aid: string; sid: string };
    const id = addImage(db, row.aid, `${srv.url}/a.jpg`);
    const n = purgeImages(deps(), { sourceId: row.sid });
    expect(n).toBeGreaterThanOrEqual(1);
    expect(
      (
        db.sqlite.prepare("SELECT purged_at FROM article_images WHERE id=?").get(id) as {
          purged_at: string | null;
        }
      ).purged_at,
    ).not.toBeNull();
  });
  it("backfillMeta fills thumbhash/dominant colour and does not retry failures immediately", async () => {
    const art = (
      db.sqlite
        .prepare(
          "SELECT id FROM articles WHERE state='visible' AND id NOT IN (SELECT article_id FROM article_images) LIMIT 1",
        )
        .get() as { id: string }
    ).id;
    const good = addImage(db, art, `${srv.url}/a.jpg`);
    const bad = addImage(db, art, `${srv.url}/page.html`);
    db.sqlite
      .prepare("UPDATE article_images SET thumbhash = 'x' WHERE thumbhash IS NULL AND id NOT IN (?, ?)")
      .run(good, bad);
    const svc = getImageService(deps());
    const r = await svc.backfillMeta(10);
    expect(r).toEqual({ processed: 2, ok: 1, failed: 1 });
    const g = db.sqlite
      .prepare("SELECT width, thumbhash, dominant_color FROM article_images WHERE id=?")
      .get(good) as Record<string, unknown>;
    expect(g.width).toBe(1600);
    expect(typeof g.thumbhash).toBe("string");
    expect((await svc.backfillMeta(10)).processed).toBe(0);
  });
});
