import { AccountExportSchema, SignInResultSchema } from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { count } from "../profile/helpers";
import { type AccountsEnv, makeAccountsEnv, newDevice } from "./env";

let env: AccountsEnv;
beforeAll(async () => {
  env = await makeAccountsEnv();
});
afterAll(() => env.close());

const storyShort = () =>
  (
    env.db.sqlite.prepare("SELECT short_id FROM stories WHERE state='visible' LIMIT 1").get() as {
      short_id: string;
    }
  ).short_id;
const topic = () => (env.db.sqlite.prepare("SELECT slug FROM topics LIMIT 1").get() as { slug: string }).slug;

describe("providers", () => {
  it("reports email on (test mail), passkey on, Apple/Google off until client ids exist", async () => {
    const p = (await env.get("/v1/accounts/providers")).json();
    expect(p).toMatchObject({ email: true, passkey: true, apple: false, google: false, appleClientId: null });
  });
});

describe("email one-time code", () => {
  it("stores no plain email and no plain code; the code is 6 digits", async () => {
    const email = "Ayse.Demir@Example.com";
    const code = await env.codeFor(email);
    expect(code).toMatch(/^\d{6}$/);
    const dump = JSON.stringify(env.db.sqlite.prepare("SELECT * FROM account_login_codes").all());
    expect(dump).not.toContain(code);
    expect(dump.toLowerCase()).not.toContain("ayse");
    expect((env.mail.outbox.at(-1) as { to: string }).to).toBe("ayse.demir@example.com");
  });

  it("answers the same for known and unknown addresses (no enumeration)", async () => {
    const a = await env.post("/v1/accounts/email/request", undefined, { email: "nobody-known@example.com" });
    expect(a.statusCode).toBe(202);
    expect(a.json()).toEqual({ ok: true, resendAfterSec: 30 });
  });

  it("rejects a wrong code, locks after 5 tries, and a fresh code works", async () => {
    const d = await newDevice(env.app);
    const email = "lock@example.com";
    const good = await env.codeFor(email);
    const bad = good === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i++) {
      const r = await env.post("/v1/accounts/email/verify", d.h, { email, code: bad });
      expect(r.statusCode).toBe(401);
    }
    expect((await env.post("/v1/accounts/email/verify", d.h, { email, code: good })).statusCode).toBe(401);
    env.clock.advance(31_000);
    const fresh = await env.codeFor(email);
    expect((await env.post("/v1/accounts/email/verify", d.h, { email, code: fresh })).statusCode).toBe(200);
  });

  it("expires after 10 minutes and works once", async () => {
    const d = await newDevice(env.app);
    const email = "expire@example.com";
    const code = await env.codeFor(email);
    env.clock.advance(10 * 60_000 + 1000);
    expect((await env.post("/v1/accounts/email/verify", d.h, { email, code })).statusCode).toBe(401);
    const c2 = await env.codeFor(email);
    expect((await env.post("/v1/accounts/email/verify", d.h, { email, code: c2 })).statusCode).toBe(200);
    expect((await env.post("/v1/accounts/email/verify", d.h, { email, code: c2 })).statusCode).toBe(401);
  });

  it("rate limits requests per address: 30 s apart, 3 per hour", async () => {
    const email = "limit@example.com";
    expect((await env.post("/v1/accounts/email/request", undefined, { email })).statusCode).toBe(202);
    expect((await env.post("/v1/accounts/email/request", undefined, { email })).statusCode).toBe(429);
    env.clock.advance(31_000);
    expect((await env.post("/v1/accounts/email/request", undefined, { email })).statusCode).toBe(202);
    env.clock.advance(31_000);
    expect((await env.post("/v1/accounts/email/request", undefined, { email })).statusCode).toBe(202);
    env.clock.advance(31_000);
    expect((await env.post("/v1/accounts/email/request", undefined, { email })).statusCode).toBe(429);
  });

  it("needs a device token and a valid body", async () => {
    expect(
      (await env.post("/v1/accounts/email/verify", undefined, { email: "x@example.com", code: "123456" }))
        .statusCode,
    ).toBe(401);
    expect((await env.post("/v1/accounts/email/request", undefined, { email: "nope" })).statusCode).toBe(422);
  });
});

describe("sign-in, merge and sync", () => {
  it("creates the account and merges the anonymous device; a second device sees the same saves", async () => {
    const phone = await newDevice(env.app, "ios");
    const web = await newDevice(env.app, "web");
    const sid = storyShort();
    const put = (d: { h: Record<string, string> }, url: string, payload: unknown) =>
      env.app.inject({ method: "PUT", url, headers: d.h, payload: payload as object });
    expect(
      (await put(phone, "/v1/devices/me/bookmarks", { subject: "story", shortId: sid })).statusCode,
    ).toBe(200);
    expect((await put(phone, "/v1/devices/me/follows", { kind: "topic", ref: topic() })).statusCode).toBe(
      200,
    );

    const { body, sh } = await env.signIn("sync@example.com", phone);
    expect(SignInResultSchema.parse(body)).toBeTruthy();
    expect(body.created).toBe(true);
    expect(body.merged).toEqual({ bookmarks: 1, follows: 1, mutes: 0 });
    expect(body.account.emailHint).toBe("s***@example.com");
    expect(body.session.token).toMatch(/^ses_/);
    // phone still sees its data (now read from the account)
    expect((await env.get("/v1/devices/me/bookmarks", phone.h)).json().items).toHaveLength(1);

    // second, empty device signs in to the same account: same saves + follows
    const second = await env.signIn("sync@example.com", web);
    expect(second.body.created).toBe(false);
    expect(second.body.account.id).toBe(body.account.id);
    expect((await env.get("/v1/devices/me/bookmarks", web.h)).json().items).toHaveLength(1);
    expect((await env.get("/v1/devices/me/follows", web.h)).json().items).toHaveLength(1);
    expect((await env.get("/v1/devices/me", web.h)).json().follows).toHaveLength(1);
    // writes from either device land in the same place
    expect(
      (
        await env.app.inject({
          method: "DELETE",
          url: `/v1/devices/me/bookmarks/story/${sid}`,
          headers: web.h,
        })
      ).statusCode,
    ).toBe(204);
    expect((await env.get("/v1/devices/me/bookmarks", phone.h)).json().items).toHaveLength(0);

    // sessions: both devices listed, current marked
    const list = (await env.get("/v1/accounts/sessions", sh)).json().items as {
      current: boolean;
      platform: string;
    }[];
    expect(list.map((s) => s.platform).sort()).toEqual(["ios", "web"]);
    expect(list.filter((s) => s.current)).toHaveLength(1);
  });

  it("merges a later anonymous device's content into an existing account without duplicates", async () => {
    const a = await newDevice(env.app);
    const b = await newDevice(env.app);
    const sid = storyShort();
    for (const d of [a, b])
      await env.app.inject({
        method: "PUT",
        url: "/v1/devices/me/bookmarks",
        headers: d.h,
        payload: { subject: "story", shortId: sid },
      });
    await env.signIn("merge@example.com", a);
    const r = await env.signIn("merge@example.com", b);
    expect(r.body.merged.bookmarks).toBe(0); // same story: ignored, not doubled
    expect((await env.get("/v1/devices/me/bookmarks", b.h)).json().items).toHaveLength(1);
  });

  it("push recipients follow the account's follows on every linked device", async () => {
    const { loadRecipients } = await import("../../src/modules/push/service");
    const d = await newDevice(env.app);
    await env.app.inject({
      method: "PUT",
      url: "/v1/devices/me/follows",
      headers: d.h,
      payload: { kind: "topic", ref: topic() },
    });
    await env.signIn("push@example.com", d);
    const rec = loadRecipients(env.deps).find((r) => r.deviceId === d.id);
    expect(rec?.follows.topics.has(topic())).toBe(true);
    expect(
      loadRecipients(env.deps).some((r) =>
        env.db.sqlite
          .prepare("SELECT 1 FROM devices WHERE id = ? AND app_version = 'account-home'")
          .get(r.deviceId),
      ),
    ).toBe(false);
  });

  it("rotates the session token and keeps the old one for two minutes only", async () => {
    const d = await newDevice(env.app);
    const { sh } = await env.signIn("rotate@example.com", d);
    const next = (await env.post("/v1/accounts/session/refresh", sh)).json();
    expect(next.token).not.toBe(sh.authorization.slice(7));
    expect((await env.get("/v1/accounts/me", { authorization: `Bearer ${next.token}` })).statusCode).toBe(
      200,
    );
    expect((await env.get("/v1/accounts/me", sh)).statusCode).toBe(200); // grace
    env.clock.advance(3 * 60_000);
    expect((await env.get("/v1/accounts/me", sh)).statusCode).toBe(401);
    // tokens are stored hashed
    const dump = JSON.stringify(env.db.sqlite.prepare("SELECT * FROM account_sessions").all());
    expect(dump).not.toContain(next.token);
  });

  it("signs one device out, then everywhere; content stays with the account", async () => {
    const a = await newDevice(env.app);
    const b = await newDevice(env.app);
    await env.app.inject({
      method: "PUT",
      url: "/v1/devices/me/follows",
      headers: a.h,
      payload: { kind: "topic", ref: topic() },
    });
    const sa = await env.signIn("out@example.com", a);
    const sb = await env.signIn("out@example.com", b);
    expect((await env.post("/v1/accounts/signout", sa.sh, {})).statusCode).toBe(204);
    expect((await env.get("/v1/accounts/me", sa.sh)).statusCode).toBe(401);
    expect((await env.get("/v1/devices/me/follows", a.h)).json().items).toHaveLength(0); // anonymous again
    expect((await env.get("/v1/devices/me/follows", b.h)).json().items).toHaveLength(1);
    const c = await newDevice(env.app);
    const sc = await env.signIn("out@example.com", c);
    expect((await env.post("/v1/accounts/signout", sc.sh, { all: true })).statusCode).toBe(204);
    expect((await env.get("/v1/accounts/me", sb.sh)).statusCode).toBe(401);
    expect((await env.get("/v1/devices/me/follows", b.h)).json().items).toHaveLength(0);
    env.clock.advance(61 * 60_000); // 3 codes per hour per address
    const again = await env.signIn("out@example.com", b);
    expect(again.body.created).toBe(false);
    expect((await env.get("/v1/devices/me/follows", b.h)).json().items).toHaveLength(1);
  });

  it("signs a single other device out by id", async () => {
    const a = await newDevice(env.app);
    const b = await newDevice(env.app);
    const sa = await env.signIn("byid@example.com", a);
    await env.signIn("byid@example.com", b);
    const other = (await env.get("/v1/accounts/sessions", sa.sh))
      .json()
      .items.find((s: { current: boolean }) => !s.current);
    expect(
      (await env.app.inject({ method: "DELETE", url: `/v1/accounts/sessions/${other.id}`, headers: sa.sh }))
        .statusCode,
    ).toBe(204);
    expect((await env.get("/v1/accounts/sessions", sa.sh)).json().items).toHaveLength(1);
    expect(
      (
        await env.app.inject({
          method: "DELETE",
          url: "/v1/accounts/sessions/nonexistent-id",
          headers: sa.sh,
        })
      ).statusCode,
    ).toBe(404);
  });
});

describe("export and deletion", () => {
  it("exports account + synced data, then deletes everything of the account", async () => {
    const d = await newDevice(env.app);
    await env.app.inject({
      method: "PUT",
      url: "/v1/devices/me/bookmarks",
      headers: d.h,
      payload: { subject: "story", shortId: storyShort() },
    });
    const { body, sh } = await env.signIn("gone@example.com", d);
    const exp = AccountExportSchema.parse((await env.get("/v1/accounts/export", sh)).json());
    expect((exp.data as { bookmarks: unknown[] }).bookmarks).toHaveLength(1);
    expect(JSON.stringify(exp)).not.toContain("gone@example.com");
    const home = (
      env.db.sqlite.prepare("SELECT home_device_id AS h FROM accounts WHERE id = ?").get(body.account.id) as {
        h: string;
      }
    ).h;
    expect((await env.app.inject({ method: "DELETE", url: "/v1/accounts/me", headers: sh })).statusCode).toBe(
      204,
    );
    expect((await env.get("/v1/accounts/me", sh)).statusCode).toBe(401);
    expect(count(env.db, "accounts", "id = ?", body.account.id)).toBe(0);
    expect(count(env.db, "account_sessions", "account_id = ?", body.account.id)).toBe(0);
    expect(count(env.db, "devices", "id = ?", home)).toBe(0);
    expect(count(env.db, "bookmarks", "device_id = ?", home)).toBe(0);
    // the device itself is a normal anonymous profile again; signing in with the same email makes a NEW account
    expect((await env.get("/v1/devices/me", d.h)).statusCode).toBe(200);
    const again = await env.signIn("gone@example.com", d);
    expect(again.body.created).toBe(true);
    expect(again.body.account.id).not.toBe(body.account.id);
  });

  it("management endpoints refuse a device token or garbage", async () => {
    const d = await newDevice(env.app);
    expect((await env.get("/v1/accounts/me", d.h)).statusCode).toBe(401);
    expect(
      (await env.get("/v1/accounts/export", { authorization: "Bearer ses_garbagegarbagegarbagegarbage" }))
        .statusCode,
    ).toBe(401);
  });
});

describe("admin stats", () => {
  it("counts only, behind the admin token", async () => {
    expect((await env.get("/v1/admin/accounts/stats")).statusCode).toBe(401);
    const r = await env.get("/v1/admin/accounts/stats", { authorization: "Bearer admin-token-0123456789" });
    expect(r.statusCode).toBe(200);
    const s = r.json();
    expect(s.accounts).toBeGreaterThan(0);
    expect(s.byProvider.email).toBeGreaterThan(0);
    expect(JSON.stringify(s)).not.toMatch(/@/);
  });
});

describe("retention", () => {
  it("keeps the hidden home device alive while a linked device is used", async () => {
    const { runRetention } = await import("../../src/modules/profile");
    const d = await newDevice(env.app);
    const { body } = await env.signIn("keep@example.com", d);
    env.clock.advance(100 * 86_400_000);
    await env.get("/v1/devices/me/follows", d.h); // touches the home (hourly)
    runRetention(env.deps, new Date(env.clock.now()));
    expect(count(env.db, "accounts", "id = ?", body.account.id)).toBe(1);
    expect(
      env.db.sqlite
        .prepare("SELECT 1 FROM devices WHERE id = (SELECT home_device_id FROM accounts WHERE id = ?)")
        .get(body.account.id),
    ).toBeTruthy();
  });
});

describe("review fixes", () => {
  it("only the newest emailed code works", async () => {
    const d = await newDevice(env.app);
    const email = "newest@example.com";
    const first = await env.codeFor(email);
    env.clock.advance(31_000);
    const second = await env.codeFor(email);
    if (first !== second)
      expect((await env.post("/v1/accounts/email/verify", d.h, { email, code: first })).statusCode).toBe(401);
    expect((await env.post("/v1/accounts/email/verify", d.h, { email, code: second })).statusCode).toBe(200);
  });

  it("a device whose session expired stops reading the account's data; signing in again keeps one session per device", async () => {
    const a = await newDevice(env.app);
    const b = await newDevice(env.app);
    await env.app.inject({
      method: "PUT",
      url: "/v1/devices/me/follows",
      headers: a.h,
      payload: { kind: "topic", ref: topic() },
    });
    await env.signIn("expiry@example.com", a);
    expect((await env.get("/v1/devices/me/follows", a.h)).json().items).toHaveLength(1);
    env.clock.advance(91 * 86_400_000);
    const sb = await env.signIn("expiry@example.com", b); // opening a session sweeps the expired one
    expect((await env.get("/v1/devices/me/follows", a.h)).json().items).toHaveLength(0);
    const again = await env.signIn("expiry@example.com", b);
    expect((await env.get("/v1/accounts/sessions", again.sh)).json().items).toHaveLength(1);
    expect(sb.body.session.token).not.toBe(again.body.session.token);
  });

  it("refuses to start when ADA_AUTH_PEPPER differs from the pepper stored with existing accounts", async () => {
    const { assertPepper } = await import("../../src/modules/accounts/service");
    await env.signIn("pepper@example.com", await newDevice(env.app)); // stores the pepper
    const other = { ...env.deps, config: { ...env.deps.config, ADA_AUTH_PEPPER: "x".repeat(32) } };
    expect(() => assertPepper(other)).toThrow(/ADA_AUTH_PEPPER/);
    expect(() => assertPepper(env.deps)).not.toThrow();
  });
});
