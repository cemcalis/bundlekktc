import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import socialPlugin, { setSocialOverrides } from "../../src/modules/social";
import { activeSubscribers } from "../../src/modules/social/subscribers";
import { miniApp } from "../images/helpers";
import { type Env, makeEnv, pngSize } from "./helpers";

let env: Env;
let app: Awaited<ReturnType<typeof miniApp>>;
const ADMIN = "test-admin-token-0123456789";
const ref = () => env.socialStories[0] as string;

beforeAll(async () => {
  env = await makeEnv();
  setSocialOverrides({ loadPhoto: env.deps.loadPhoto, cacheDir: env.deps.cacheDir });
  env.deps.db.sqlite.prepare("UPDATE stories SET last_published_at = ?").run(new Date().toISOString());
  app = await miniApp(env.deps.db, socialPlugin, {
    ADA_ADMIN_TOKEN: ADMIN,
    META_APP_SECRET: "appsecret",
    WHATSAPP_VERIFY_TOKEN: "verify-me",
  });
}, 60_000);
afterAll(async () => {
  setSocialOverrides({});
  await app.close();
});

describe("og routes", () => {
  it("serves PNG with cache headers, ETag and 304", async () => {
    const r = await app.inject({ url: `/og/story/${ref()}.png?f=portrait&v=light` });
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toBe("image/png");
    expect(r.headers["cache-control"]).toContain("s-maxage=86400");
    expect(pngSize(r.rawPayload)).toEqual({ w: 1080, h: 1350 });
    const again = await app.inject({
      url: `/og/story/${ref()}.png?f=portrait&v=light`,
      headers: { "if-none-match": String(r.headers.etag) },
    });
    expect(again.statusCode).toBe(304);
  }, 30_000);
  it("defaults to the og format; jpg output; validates params; 404s", async () => {
    const r = await app.inject({
      url: `/og/article/${(env.deps.db.sqlite.prepare("SELECT short_id FROM articles WHERE state='visible' LIMIT 1").get() as { short_id: string }).short_id}.png`,
    });
    expect(pngSize(r.rawPayload)).toEqual({ w: 1200, h: 630 });
    const j = await app.inject({ url: `/og/story/${ref()}.jpg?f=square` });
    expect(j.headers["content-type"]).toBe("image/jpeg");
    expect((await app.inject({ url: `/og/story/${ref()}.png?f=huge` })).statusCode).toBe(400);
    expect((await app.inject({ url: "/og/story/nope1234.png" })).statusCode).toBe(404);
    expect((await app.inject({ url: `/og/story/${ref()}.gif` })).statusCode).toBe(404);
    expect((await app.inject({ url: "/og/rehber/bilinmeyen.png" })).statusCode).toBe(404);
    expect((await app.inject({ url: "/og/category/yok.png" })).statusCode).toBe(404);
    expect(pngSize((await app.inject({ url: "/og/category/spor.png?f=story" })).rawPayload)).toEqual({
      w: 1080,
      h: 1920,
    });
    expect((await app.inject({ url: "/og/rehber/gunluk.png?f=portrait" })).statusCode).toBe(200);
  }, 60_000);
});

describe("short link route", () => {
  it("302 no-store with UTM target, counts the click, unknown codes go home", async () => {
    const share = (await app.inject({ url: `/v1/stories/${ref()}/share` })).json() as {
      links: { instagram: { code: string } };
    };
    const r = await app.inject({
      url: `/l/${share.links.instagram.code}`,
      headers: { "user-agent": "Mozilla/5.0 (Android 14)", referer: "https://l.instagram.com/?u=x" },
    });
    expect(r.statusCode).toBe(302);
    expect(r.headers["cache-control"]).toBe("no-store");
    expect(String(r.headers.location)).toContain("utm_source=instagram");
    const row = env.deps.db.sqlite.prepare("SELECT channel, ua_class, referrer_host FROM link_clicks").get();
    expect(row).toEqual({ channel: "instagram", ua_class: "android", referrer_host: "l.instagram.com" });
    const u = await app.inject({ url: "/l/unknownX" });
    expect(u.statusCode).toBe(302);
    expect(String(u.headers.location)).not.toContain("utm_");
  });
});

describe("share endpoint", () => {
  it("returns the share kit; 404 for unknown", async () => {
    const r = await app.inject({ url: `/v1/stories/${ref()}/share` });
    expect(r.statusCode).toBe(200);
    const b = r.json();
    expect(Object.keys(b.cards)).toEqual(["story", "portrait", "square", "og"]);
    expect(b.whatsappText).toContain("/l/");
    expect((await app.inject({ url: "/v1/stories/zzzzzzzz/share" })).statusCode).toBe(404);
  });
});

describe("admin routes", () => {
  const auth = { authorization: `Bearer ${ADMIN}` };
  it("require the admin token", async () => {
    expect((await app.inject({ url: "/admin/social/posts" })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          url: "/admin/social/posts",
          headers: { authorization: "Bearer wrong-wrong-wrong-wrong" },
        })
      ).statusCode,
    ).toBe(401);
  });
  it("enqueue, list, approve, cancel", async () => {
    const c = await app.inject({
      method: "POST",
      url: "/admin/social/posts",
      headers: auth,
      payload: { channel: "whatsapp", subjectKind: "story", subjectId: ref(), format: "square" },
    });
    expect(c.statusCode).toBe(201);
    const post = c.json();
    expect(post.state).toBe("pending_approval");
    const ok = await app.inject({
      method: "POST",
      url: `/admin/social/posts/${post.id}/approve`,
      headers: auth,
    });
    expect(ok.json().state).toBe("scheduled");
    const cancel = await app.inject({
      method: "POST",
      url: `/admin/social/posts/${post.id}/cancel`,
      headers: auth,
    });
    expect(cancel.json().state).toBe("cancelled");
    expect(
      (await app.inject({ method: "POST", url: `/admin/social/posts/${post.id}/approve`, headers: auth }))
        .statusCode,
    ).toBe(409);
    const list = (await app.inject({ url: "/admin/social/posts?state=cancelled", headers: auth })).json();
    expect(list.dryRun).toBe(true);
    expect(list.items.length).toBe(1);
  });
});

describe("whatsapp webhook", () => {
  it("verifies the subscription and processes STOP with a valid signature only", async () => {
    expect(
      (
        await app.inject({
          url: "/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=777",
        })
      ).payload,
    ).toBe("777");
    expect(
      (
        await app.inject({
          url: "/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=bad&hub.challenge=777",
        })
      ).statusCode,
    ).toBe(403);
    const mk = (text: string) =>
      JSON.stringify({
        entry: [
          {
            changes: [
              { value: { messages: [{ from: "905550000009", type: "text", text: { body: text } }] } },
            ],
          },
        ],
      });
    const sign = (b: string) => `sha256=${createHmac("sha256", "appsecret").update(b).digest("hex")}`;
    const start = mk("BAŞLA");
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/webhooks/whatsapp",
          headers: { "content-type": "application/json", "x-hub-signature-256": sign(start) },
          payload: start,
        })
      ).statusCode,
    ).toBe(200);
    expect(activeSubscribers(env.deps)).toContain("905550000009");
    const stop = mk("DUR");
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/webhooks/whatsapp",
          headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=bad" },
          payload: stop,
        })
      ).statusCode,
    ).toBe(401);
    expect(activeSubscribers(env.deps)).toContain("905550000009");
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/webhooks/whatsapp",
          headers: { "content-type": "application/json", "x-hub-signature-256": sign(stop) },
          payload: stop,
        })
      ).statusCode,
    ).toBe(200);
    expect(activeSubscribers(env.deps)).not.toContain("905550000009");
  });
});
