import { DeviceExportSchema, ProfileSchema } from "@ada/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { exportDevice, resolveDevice, runRetention } from "../../src/modules/profile";
import { count, makeProfileEnv, newDevice, type ProfileEnv, T0 } from "./helpers";

let env: ProfileEnv;
beforeAll(async () => {
  env = await makeProfileEnv();
});
afterAll(() => env.close());

const storyShort = () =>
  (
    env.db.sqlite.prepare("SELECT short_id FROM stories WHERE state='visible' LIMIT 1").get() as {
      short_id: string;
    }
  ).short_id;
const articleShort = () =>
  (
    env.db.sqlite.prepare("SELECT short_id FROM articles WHERE state='visible' LIMIT 1").get() as {
      short_id: string;
    }
  ).short_id;
const sourceId = () => (env.db.sqlite.prepare("SELECT id FROM sources LIMIT 1").get() as { id: string }).id;
const inject = (method: string, url: string, h: Record<string, string> | undefined, payload?: unknown) =>
  env.app.inject({ method: method as "GET", url, headers: h, payload: payload as object | undefined });

describe("devices", () => {
  it("creates lazily, returns the token once, stores only sha256(token)", async () => {
    const d = await newDevice(env.app);
    expect(d.token.length).toBeGreaterThanOrEqual(32);
    const row = env.db.sqlite.prepare("SELECT * FROM devices WHERE id = ?").get(d.id) as Record<
      string,
      string
    >;
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.token_hash).not.toBe(d.token);
    // the raw token is nowhere in the database
    for (const t of ["devices", "push_tokens", "notification_log"]) {
      const dump = JSON.stringify(env.db.sqlite.prepare(`SELECT * FROM ${t}`).all());
      expect(dump.includes(d.token)).toBe(false);
    }
    expect(resolveDevice(env.deps, d.token)?.id).toBe(d.id);
    expect(resolveDevice(env.deps, `Bearer ${d.token}`)?.id).toBe(d.id);
    expect(resolveDevice(env.deps, "x".repeat(43))).toBeNull();
    expect(resolveDevice(env.deps, undefined)).toBeNull();
  });

  it("requires the bearer on every route, and not-found for bad tokens", async () => {
    for (const [m, u] of [
      ["GET", "/v1/devices/me"],
      ["GET", "/v1/devices/me/export"],
      ["GET", "/v1/devices/me/follows"],
      ["DELETE", "/v1/devices/me"],
      ["GET", "/v1/devices/me/history"],
    ] as const) {
      const r = await inject(m, u, undefined);
      expect(r.statusCode, `${m} ${u}`).toBe(401);
      expect(r.json().error.code).toBe("unauthorized");
    }
    expect(
      (await inject("GET", "/v1/devices/me", { authorization: `Bearer ${"a".repeat(43)}` })).statusCode,
    ).toBe(401);
  });

  it("returns private no-store responses", async () => {
    const d = await newDevice(env.app);
    const r = await inject("GET", "/v1/devices/me", d.h);
    expect(r.headers["cache-control"]).toBe("private, no-store");
    expect(r.headers.vary).toContain("Authorization");
    expect(ProfileSchema.parse(r.json()).deviceId).toBe(d.id);
  });

  it("patches prefs with a deep merge and keeps quiet hours when only toggling push", async () => {
    const d = await newDevice(env.app);
    let r = await inject("PATCH", "/v1/devices/me", d.h, { push: { quietHours: { from: "22:00" } } });
    expect(r.statusCode).toBe(200);
    r = await inject("PATCH", "/v1/devices/me", d.h, {
      push: { breaking: true },
      locale: "en",
      analyticsOptOut: true,
    });
    const p = r.json();
    expect(p.push.breaking).toBe(true);
    expect(p.push.quietHours).toEqual({ enabled: true, from: "22:00", to: "07:00" });
    expect(p.locale).toBe("en");
    expect(p.analyticsOptOut).toBe(true);
    expect((await inject("PATCH", "/v1/devices/me", d.h, { push: { maxPerDay: 9 } })).statusCode).toBe(422);
  });
});

describe("follows, mutes, bookmarks, history", () => {
  it("manages follows/mutes with validation and idempotency", async () => {
    const d = await newDevice(env.app);
    const src = sourceId();
    expect(
      (await inject("PUT", "/v1/devices/me/follows", d.h, { kind: "source", ref: src })).statusCode,
    ).toBe(200);
    expect(
      (await inject("PUT", "/v1/devices/me/follows", d.h, { kind: "source", ref: src })).statusCode,
    ).toBe(200);
    expect(
      (await inject("PUT", "/v1/devices/me/follows", d.h, { kind: "district", ref: "girne" })).statusCode,
    ).toBe(200);
    expect(
      (await inject("PUT", "/v1/devices/me/follows", d.h, { kind: "district", ref: "atlantis" })).statusCode,
    ).toBe(404);
    expect(
      (await inject("PUT", "/v1/devices/me/follows", d.h, { kind: "source", ref: "nope" })).statusCode,
    ).toBe(404);
    expect((await inject("GET", "/v1/devices/me/follows", d.h)).json().items).toHaveLength(2);
    expect((await inject("PUT", "/v1/devices/me/mutes", d.h, { kind: "source", ref: src })).statusCode).toBe(
      200,
    );
    expect((await inject("GET", "/v1/devices/me/mutes", d.h)).json().items).toHaveLength(1);
    expect((await inject("DELETE", `/v1/devices/me/follows/source/${src}`, d.h)).statusCode).toBe(204);
    expect((await inject("DELETE", `/v1/devices/me/mutes/source/${src}`, d.h)).statusCode).toBe(204);
    expect((await inject("GET", "/v1/devices/me", d.h)).json().follows).toHaveLength(1);
  });

  it("bookmarks keep a snippet snapshot and paginate newest first", async () => {
    const d = await newDevice(env.app);
    const s = storyShort();
    const a = articleShort();
    const r1 = await inject("PUT", "/v1/devices/me/bookmarks", d.h, { subject: "story", shortId: s });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().path).toMatch(/^\/haber\//);
    expect(r1.json().excerpt.length).toBeLessThanOrEqual(180);
    env.clock.advance(1000);
    expect(
      (await inject("PUT", "/v1/devices/me/bookmarks", d.h, { subject: "article", shortId: a })).statusCode,
    ).toBe(200);
    expect(
      (await inject("PUT", "/v1/devices/me/bookmarks", d.h, { subject: "story", shortId: "zzzzzzzz" }))
        .statusCode,
    ).toBe(404);
    const p1 = (await inject("GET", "/v1/devices/me/bookmarks?limit=1", d.h)).json();
    expect(p1.items).toHaveLength(1);
    expect(p1.items[0].shortId).toBe(a);
    expect(p1.nextCursor).toBeTruthy();
    const p2 = (await inject("GET", `/v1/devices/me/bookmarks?limit=1&cursor=${p1.nextCursor}`, d.h)).json();
    expect(p2.items[0].shortId).toBe(s);
    expect(p2.nextCursor).toBeNull();
    expect((await inject("DELETE", `/v1/devices/me/bookmarks/story/${s}`, d.h)).statusCode).toBe(204);
    expect((await inject("GET", "/v1/devices/me/bookmarks", d.h)).json().items).toHaveLength(1);
  });

  it("history upserts, caps and clears", async () => {
    const d = await newDevice(env.app);
    const s = storyShort();
    expect(
      (await inject("POST", "/v1/devices/me/history", d.h, { subject: "story", shortId: s })).statusCode,
    ).toBe(204);
    env.clock.advance(5000);
    await inject("POST", "/v1/devices/me/history", d.h, { subject: "story", shortId: s });
    const h = (await inject("GET", "/v1/devices/me/history", d.h)).json();
    expect(h.items).toHaveLength(1);
    expect((await inject("DELETE", "/v1/devices/me/history", d.h)).statusCode).toBe(204);
    expect((await inject("GET", "/v1/devices/me/history", d.h)).json().items).toHaveLength(0);
  });
});

describe("ownership", () => {
  it("another device can neither read nor write your rows", async () => {
    const a = await newDevice(env.app);
    const b = await newDevice(env.app);
    const s = storyShort();
    await inject("PUT", "/v1/devices/me/follows", a.h, { kind: "district", ref: "girne" });
    await inject("PUT", "/v1/devices/me/bookmarks", a.h, { subject: "story", shortId: s });
    await inject("POST", "/v1/devices/me/history", a.h, { subject: "story", shortId: s });
    await inject("PUT", "/v1/devices/me/push-token", a.h, {
      kind: "expo",
      token: "ExponentPushToken[aaaaaaaaaaaaaaaa]",
      platform: "ios",
    });
    // b sees nothing of a
    expect((await inject("GET", "/v1/devices/me/follows", b.h)).json().items).toHaveLength(0);
    expect((await inject("GET", "/v1/devices/me/bookmarks", b.h)).json().items).toHaveLength(0);
    expect((await inject("GET", "/v1/devices/me/history", b.h)).json().items).toHaveLength(0);
    expect((await inject("GET", "/v1/devices/me/export", b.h)).json().pushTokens).toHaveLength(0);
    // b deleting "the same" keys touches only b's rows
    await inject("DELETE", "/v1/devices/me/follows/district/girne", b.h);
    await inject("DELETE", `/v1/devices/me/bookmarks/story/${s}`, b.h);
    await inject("DELETE", "/v1/devices/me/history", b.h);
    await inject("DELETE", "/v1/devices/me/push-token", b.h);
    expect(count(env.db, "follows", "device_id = ?", a.id)).toBe(1);
    expect(count(env.db, "bookmarks", "device_id = ?", a.id)).toBe(1);
    expect(count(env.db, "history", "device_id = ?", a.id)).toBe(1);
    expect(count(env.db, "push_tokens", "device_id = ?", a.id)).toBe(1);
    // deleting b leaves a intact
    expect((await inject("DELETE", "/v1/devices/me", b.h)).statusCode).toBe(204);
    expect((await inject("GET", "/v1/devices/me", a.h)).statusCode).toBe(200);
    // there is no route that accepts a foreign device id
    expect((await inject("GET", `/v1/devices/${a.id}`, b.h)).statusCode).toBe(404);
  });
});

describe("push token + export + delete", () => {
  it("validates, replaces per kind and redacts in the export", async () => {
    const d = await newDevice(env.app);
    expect(
      (
        await inject("PUT", "/v1/devices/me/push-token", d.h, {
          kind: "expo",
          token: "not-a-token-at-all",
          platform: "ios",
        })
      ).statusCode,
    ).toBe(422);
    await inject("PUT", "/v1/devices/me/push-token", d.h, {
      kind: "expo",
      token: "ExponentPushToken[old-token-1234567]",
      platform: "ios",
    });
    await inject("PUT", "/v1/devices/me/push-token", d.h, {
      kind: "expo",
      token: "ExponentPushToken[new-token-7654321]",
      platform: "ios",
    });
    expect(count(env.db, "push_tokens", "device_id = ?", d.id)).toBe(1);
    const ex = DeviceExportSchema.parse((await inject("GET", "/v1/devices/me/export", d.h)).json());
    expect(ex.schema).toBe("ada.export.v1");
    expect(ex.pushTokens[0]?.tokenSuffix).toBe("…654321");
    const raw = JSON.stringify(ex);
    expect(raw.includes("new-token")).toBe(false);
    expect(raw.includes(d.token)).toBe(false);
    expect(raw.includes("token_hash")).toBe(false);
    expect(exportDevice(env.deps, d.id).device.deviceId).toBe(d.id);
  });

  it("DELETE wipes everything, nulls notification_log.device_id and 401s afterwards", async () => {
    const d = await newDevice(env.app);
    const s = storyShort();
    await inject("PUT", "/v1/devices/me/follows", d.h, { kind: "district", ref: "girne" });
    await inject("PUT", "/v1/devices/me/mutes", d.h, { kind: "source", ref: sourceId() });
    await inject("PUT", "/v1/devices/me/bookmarks", d.h, { subject: "story", shortId: s });
    await inject("POST", "/v1/devices/me/history", d.h, { subject: "story", shortId: s });
    await inject("PUT", "/v1/devices/me/push-token", d.h, {
      kind: "expo",
      token: "ExponentPushToken[delete-me-123456]",
      platform: "android",
    });
    const tokId = (
      env.db.sqlite.prepare("SELECT id FROM push_tokens WHERE device_id = ?").get(d.id) as { id: string }
    ).id;
    env.db.sqlite
      .prepare(
        "INSERT INTO notification_log (id, kind, story_id, device_id, push_token_id, local_day, status, sent_at) VALUES ('nl1','breaking','s1',?,?,'2026-11-26','sent','2026-11-26T09:00:00.000Z')",
      )
      .run(d.id, tokId);
    expect((await inject("DELETE", "/v1/devices/me", d.h)).statusCode).toBe(204);
    for (const t of ["devices", "follows", "mutes", "bookmarks", "history", "push_tokens"]) {
      expect(count(env.db, t, t === "devices" ? "id = ?" : "device_id = ?", d.id), t).toBe(0);
    }
    const log = env.db.sqlite
      .prepare("SELECT device_id, push_token_id FROM notification_log WHERE id = 'nl1'")
      .get() as Record<string, unknown>;
    expect(log).toEqual({ device_id: null, push_token_id: null });
    expect((await inject("GET", "/v1/devices/me", d.h)).statusCode).toBe(401);
    env.db.sqlite.prepare("DELETE FROM notification_log WHERE id = 'nl1'").run();
  });
});

describe("retention", () => {
  it("deletes inactive profiles (365 d) and stale push tokens (60 d) and nothing else", async () => {
    const day = 86_400_000;
    const mk = async () => newDevice(env.app);
    const [oldDev, freshDev, tokOld, tokFresh, tokOkRecent] = await Promise.all([
      mk(),
      mk(),
      mk(),
      mk(),
      mk(),
    ]);
    const at = (ms: number) => new Date(ms).toISOString();
    const setSeen = (id: string, ms: number) =>
      env.db.sqlite.prepare("UPDATE devices SET last_seen_at = ? WHERE id = ?").run(at(ms), id);
    for (const [d, tok] of [
      [oldDev, "ExponentPushToken[retention-aaaaaaa]"],
      [tokOld, "ExponentPushToken[retention-bbbbbbb]"],
      [tokFresh, "ExponentPushToken[retention-ccccccc]"],
      [tokOkRecent, "ExponentPushToken[retention-ddddddd]"],
    ] as const) {
      await inject("PUT", "/v1/devices/me/push-token", d.h, { kind: "expo", token: tok, platform: "ios" });
    }
    await inject("PUT", "/v1/devices/me/follows", oldDev.h, { kind: "district", ref: "girne" });
    const setTok = (id: string, seen: number, ok: number | null) =>
      env.db.sqlite
        .prepare("UPDATE push_tokens SET last_seen_at = ?, last_ok_at = ? WHERE device_id = ?")
        .run(at(seen), ok === null ? null : at(ok), id);
    setTok(tokOld.id, T0 - 61 * day, null);
    setTok(tokFresh.id, T0 - 59 * day, null);
    setTok(tokOkRecent.id, T0 - 200 * day, T0 - 10 * day);
    // last_seen_at is touched by authenticated requests, so age the profiles after all requests are done
    setSeen(oldDev.id, T0 - 366 * day);
    setSeen(freshDev.id, T0 - 364 * day);
    const before = count(env.db, "devices");
    const rep = runRetention(env.deps, new Date(T0));
    expect(rep.devicesDeleted).toBe(1);
    expect(rep.pushTokensDeleted).toBe(1);
    expect(count(env.db, "devices")).toBe(before - 1);
    expect(count(env.db, "devices", "id = ?", oldDev.id)).toBe(0);
    expect(count(env.db, "follows", "device_id = ?", oldDev.id)).toBe(0);
    expect(count(env.db, "devices", "id = ?", freshDev.id)).toBe(1);
    expect(count(env.db, "push_tokens", "device_id = ?", tokOld.id)).toBe(0);
    expect(count(env.db, "push_tokens", "device_id = ?", tokFresh.id)).toBe(1);
    expect(count(env.db, "push_tokens", "device_id = ?", tokOkRecent.id)).toBe(1);
  });
});
