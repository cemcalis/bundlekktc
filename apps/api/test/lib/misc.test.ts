import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { LruCache } from "../../src/lib/cache";
import { AppError, errors, installErrorHandler } from "../../src/lib/errors";
import { cacheControl, etagMatches, etagOf, sendCacheable } from "../../src/lib/http-cache";
import { monotonicShortId, shortId, ulid } from "../../src/lib/ids";
import { signImageUrl, verifyImageParams } from "../../src/lib/image-sign";
import { createLogger, genRequestId } from "../../src/lib/logger";
import { rateLimitRoute, rateLimits } from "../../src/lib/rate-limit";
import { fakeClock } from "../../src/lib/time";

describe("ids", () => {
  it("ulid is monotonic within a millisecond", () => {
    const ids = Array.from({ length: 200 }, () => ulid(1_700_000_000_000));
    expect(ids.every((x) => /^[0-9A-HJKMNP-TV-Z]{26}$/.test(x))).toBe(true);
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(200);
  });
  it("short ids are URL-safe and monotonic variants sort", () => {
    expect(shortId(12)).toMatch(/^[0-9A-Za-z]{12}$/);
    const a = Array.from({ length: 100 }, () => monotonicShortId(5_000_000));
    expect(new Set(a).size).toBe(100);
    expect([...a].sort()).toEqual(a);
    expect(monotonicShortId(5_000_100) > (a.at(-1) as string)).toBe(true);
  });
});

describe("cache", () => {
  it("evicts LRU and expires by ttl", () => {
    const clock = fakeClock(0);
    const c = new LruCache<string, number>({ max: 2, ttlMs: 100, clock });
    c.set("a", 1);
    c.set("b", 2);
    c.get("a");
    c.set("c", 3);
    expect(c.get("b")).toBeUndefined();
    expect(c.get("a")).toBe(1);
    clock.advance(101);
    expect(c.get("a")).toBeUndefined();
  });
  it("stale-while-revalidate and dedupes concurrent loads", async () => {
    const clock = fakeClock(0);
    const c = new LruCache<string, number>({ ttlMs: 100, staleMs: 1000, clock });
    let calls = 0;
    const load = async () => ++calls;
    const [x, y] = await Promise.all([c.getOrLoad("k", load), c.getOrLoad("k", load)]);
    expect([x, y, calls]).toEqual([1, 1, 1]);
    clock.advance(200); // stale
    expect(await c.getOrLoad("k", load)).toBe(1); // stale served
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toBe(2);
    expect(c.get("k")).toBe(2);
    clock.advance(5000);
    expect(c.peek("k")).toBeUndefined();
  });
});

describe("http-cache", () => {
  it("etag matching and cache-control", () => {
    const e = etagOf("x");
    expect(etagMatches(e, e)).toBe(true);
    expect(etagMatches(`"zzz", ${e}`, e)).toBe(true);
    expect(etagMatches("*", e)).toBe(true);
    expect(etagMatches(undefined, e)).toBe(false);
    expect(cacheControl({ maxAge: 60, sMaxAge: 300, staleWhileRevalidate: 30 })).toBe(
      "public, max-age=60, s-max-age=300, stale-while-revalidate=30".replace("s-max-age", "s-maxage"),
    );
    expect(cacheControl({ noStore: true })).toBe("no-store");
  });
  it("answers 304 through Fastify", async () => {
    const app = Fastify();
    app.get("/x", (req, reply) =>
      sendCacheable(req, reply, { a: 1 }, { maxAge: 30, lastModified: 1_700_000_000_000 }),
    );
    const r1 = await app.inject("/x");
    expect(r1.statusCode).toBe(200);
    expect(r1.headers["cache-control"]).toBe("public, max-age=30");
    expect(r1.json()).toEqual({ a: 1 });
    const r2 = await app.inject({ url: "/x", headers: { "if-none-match": String(r1.headers.etag) } });
    expect(r2.statusCode).toBe(304);
    expect(r2.body).toBe("");
    const r3 = await app.inject({
      url: "/x",
      headers: { "if-modified-since": new Date(1_700_000_000_000).toUTCString() },
    });
    expect(r3.statusCode).toBe(304);
    await app.close();
  });
});

describe("errors", () => {
  it("formats AppError, validation, 404 and unknown errors", async () => {
    const app = Fastify();
    installErrorHandler(app);
    app.get("/nf", () => {
      throw errors.notFound("yok", { id: 1 });
    });
    app.get("/boom", () => {
      throw new Error("secret detail");
    });
    app.get("/rl", () => {
      throw errors.rateLimited("yavaş", 7);
    });
    app.post(
      "/v",
      { schema: { body: { type: "object", required: ["a"], properties: { a: { type: "string" } } } } },
      () => "ok",
    );
    const nf = await app.inject("/nf");
    expect(nf.statusCode).toBe(404);
    expect(nf.json()).toEqual({ error: { code: "not_found", message: "yok", details: { id: 1 } } });
    const boom = await app.inject("/boom");
    expect(boom.statusCode).toBe(500);
    expect(JSON.stringify(boom.json())).not.toContain("secret");
    expect(boom.json().error.code).toBe("internal");
    expect((await app.inject("/rl")).headers["retry-after"]).toBe("7");
    const v = await app.inject({ method: "POST", url: "/v", payload: {} });
    expect(v.statusCode).toBe(422);
    expect(v.json().error.code).toBe("validation_failed");
    expect((await app.inject("/missing")).json().error.code).toBe("not_found");
    expect(new AppError("conflict").status).toBe(409);
    await app.close();
  });
});

describe("image-sign", () => {
  const secret = "s3cret";
  const parse = (u: string) =>
    Object.fromEntries(new URL(u, "http://x").searchParams) as Record<string, string>;
  it("signs and verifies, rejects tampering and expiry", () => {
    const u = signImageUrl("https://a.test/i.jpg?x=1&y=2", { secret, width: 640 });
    const p = parse(u);
    expect(verifyImageParams(p, secret)).toEqual({
      ok: true,
      url: "https://a.test/i.jpg?x=1&y=2",
      width: 640,
    });
    expect(verifyImageParams({ ...p, u: "https://evil.test/i.jpg" }, secret)).toMatchObject({
      ok: false,
      reason: "bad_signature",
    });
    expect(verifyImageParams({ ...p, w: "9999" }, secret)).toMatchObject({ ok: false });
    expect(verifyImageParams(p, "other")).toMatchObject({ ok: false });
    expect(verifyImageParams({ u: p.u }, secret)).toMatchObject({ reason: "missing" });
    const e = parse(signImageUrl("https://a.test/i.jpg", { secret, expiresAt: 1000 }));
    expect(verifyImageParams(e, secret, 999).ok).toBe(true);
    expect(verifyImageParams(e, secret, 1001)).toMatchObject({ ok: false, reason: "expired" });
    expect(verifyImageParams({ ...e, e: "999999" }, secret, 1001)).toMatchObject({ reason: "bad_signature" });
  });
});

describe("logger and rate-limit", () => {
  it("creates a logger and request ids", () => {
    expect(createLogger({ level: "silent" }).level).toBe("silent");
    expect(genRequestId({ headers: { "x-request-id": "abc-123456" } })).toBe("abc-123456");
    expect(genRequestId({ headers: { "x-request-id": "bad id!" } })).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("presets", () => {
    expect(rateLimitRoute("ai").config.rateLimit).toEqual(rateLimits.ai);
  });
});
