import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type App, buildApp } from "../../src/app";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { resetAdminAuthLimiter } from "../../src/modules/admin/auth";

// biome-ignore lint/suspicious/noExplicitAny: loosely typed JSON in tests
type Rec = Record<string, any>;
const TOKEN = "test-admin-token-0123456789";
const ADMIN = { authorization: `Bearer ${TOKEN}` };

let app: App;
const call = async (
  method: "GET" | "POST" | "PUT" | "DELETE",
  url: string,
  payload?: unknown,
  headers: Record<string, string> = ADMIN,
) => {
  const res = await app.inject({
    method,
    url,
    headers,
    ...(payload === undefined ? {} : { payload: payload as never }),
  });
  return {
    status: res.statusCode,
    body: (res.body ? JSON.parse(res.body) : {}) as Rec,
    headers: res.headers,
  };
};
const newDevice = async () => {
  const r = await call("POST", "/v1/devices", { platform: "ios", locale: "tr" }, {});
  return { H: { authorization: `Bearer ${r.body.token}` }, id: r.body.deviceId as string };
};

beforeAll(async () => {
  const db = await createTestDb();
  seedDemo(db);
  app = await buildApp({
    db,
    config: { NODE_ENV: "test", ADA_ADMIN_TOKEN: TOKEN, ADA_ELECTION_MODE: false },
  });
  await app.ready();
});
afterAll(async () => {
  await app.close();
});
beforeEach(() => resetAdminAuthLimiter());

describe("Push Studio admin api", () => {
  it("requires the admin token and never caches", async () => {
    expect((await call("GET", "/v1/admin/push/overview", undefined, {})).status).toBe(401);
    const r = await call("GET", "/v1/admin/push/overview");
    expect(r.status).toBe(200);
    expect(r.headers["cache-control"]).toContain("no-store");
    expect(r.body).toMatchObject({
      pause: { paused: false },
      senders: { dryRun: true },
      stats: { campaigns: expect.any(Number) },
    });
  });

  it("rules: read, patch (audited), validation error, reset", async () => {
    const g = await call("GET", "/v1/admin/push/rules");
    expect(g.body.rules.breaking.minSources).toBe(3);
    const p = await call("PUT", "/v1/admin/push/rules", {
      breaking: { minSources: 2 },
      approval: { enabled: true, autoSendSec: 45 },
    });
    expect(p.status).toBe(200);
    expect(p.body.rules).toMatchObject({
      breaking: { minSources: 2 },
      approval: { enabled: true, autoSendSec: 45 },
    });
    expect((await call("PUT", "/v1/admin/push/rules", { breaking: { minSources: 99 } })).status).toBe(422);
    const audit = await call("GET", "/v1/admin/push/audit");
    expect(audit.body.items[0]).toMatchObject({ action: "push.rules.update", actor: "admin" });
    expect((await call("POST", "/v1/admin/push/rules/reset")).body.rules.breaking.minSources).toBe(3);
  });

  it("kill switch toggles and blocks manual sends", async () => {
    const d = await newDevice();
    await call("PUT", "/v1/push/settings", { important: true }, d.H);
    const on = await call("POST", "/v1/admin/push/pause", { paused: true, reason: "deneme" });
    expect(on.body).toMatchObject({ paused: true, reason: "deneme", by: "admin" });
    const blocked = await call("POST", "/v1/admin/push/campaigns", {
      tier: "important",
      title: "A",
      body: "B",
      audience: {},
    });
    expect(blocked.status).toBe(409);
    expect((await call("POST", "/v1/admin/push/pause", { paused: false })).body.paused).toBe(false);
  });

  it("device settings, pairing, test push, inbox, open beacon (end to end, dry run)", async () => {
    const d = await newDevice();
    const s = await call(
      "PUT",
      "/v1/push/settings",
      { breaking: true, important: true, sound: false, topics: ["ekonomi"] },
      d.H,
    );
    expect(s.body).toMatchObject({ breaking: true, important: true, sound: false, topics: ["ekonomi"] });
    expect((await call("GET", "/v1/push/settings", undefined, d.H)).body.important).toBe(true);
    expect((await call("GET", "/v1/push/settings", undefined, {})).status).toBe(401);

    // no test device yet
    expect((await call("POST", "/v1/admin/push/test", { title: "T", body: "B" })).status).toBe(409);
    const pair = await call("POST", "/v1/admin/push/test-devices/pairing", { label: "Ofis iPhone" });
    expect(pair.body.code).toMatch(/^[A-Z2-9]{6}$/);
    expect((await call("POST", "/v1/push/pair", { code: "ZZZZZZ" }, d.H)).status).toBe(404);
    const ok = await call("POST", "/v1/push/pair", { code: pair.body.code.toLowerCase() }, d.H);
    expect(ok.body).toMatchObject({ ok: true, label: "Ofis iPhone" });
    expect((await call("POST", "/v1/push/pair", { code: pair.body.code }, d.H)).status).toBe(404); // single use
    expect((await call("GET", "/v1/admin/push/test-devices")).body.items[0]).toMatchObject({
      deviceId: d.id,
      label: "Ofis iPhone",
    });

    // the device has no token: the test still lands in its inbox
    const t = await call("POST", "/v1/admin/push/test", {
      title: "Deneme",
      body: "Merhaba",
      tier: "breaking",
    });
    expect(t.status).toBe(200);
    expect(t.body.devices).toBe(1);
    const inbox = await call("GET", "/v1/push/inbox", undefined, d.H);
    expect(inbox.body.unread).toBe(1);
    expect(inbox.body.items[0]).toMatchObject({
      title: "Deneme",
      body: "Merhaba",
      tier: "breaking",
      readAt: null,
    });
    expect((await call("GET", "/v1/push/inbox/unread", undefined, d.H)).body.unread).toBe(1);
    expect((await call("POST", "/v1/push/inbox/read", { id: inbox.body.items[0].id }, d.H)).body.unread).toBe(
      0,
    );
    expect(
      (await call("DELETE", `/v1/push/inbox?id=${inbox.body.items[0].id}`, undefined, d.H)).body.unread,
    ).toBe(0);
    expect((await call("GET", "/v1/push/inbox", undefined, d.H)).body.items).toHaveLength(0);
    expect((await call("POST", "/v1/push/opened", { token: "nothex" }, {})).status).toBe(422);
    expect((await call("POST", "/v1/push/opened", { token: "0".repeat(24) }, {})).status).toBe(204);
    expect((await call("DELETE", `/v1/admin/push/test-devices/${d.id}`)).status).toBe(204);
  });

  it("composer: segment send with history numbers, schedule, cancel, estimate", async () => {
    const a = await newDevice();
    const b = await newDevice();
    await call("PUT", "/v1/push/settings", { important: true }, a.H);
    await call("PUT", "/v1/push/settings", { important: true }, b.H);
    const est = await call("POST", "/v1/admin/push/audience/estimate", { tier: "important", audience: {} });
    expect(est.body.devices).toBeGreaterThanOrEqual(2);
    const sent = await call("POST", "/v1/admin/push/campaigns", {
      tier: "important",
      title: "Su kesintisi",
      body: "Yarın 09:00-13:00 Girne'de su kesintisi",
      variants: { en: { title: "Water cut", body: "Tomorrow 09:00-13:00 in Kyrenia" } },
      audience: { platforms: ["ios"] },
      url: "https://example.com/duyuru",
    });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ kind: "manual", state: "sent", createdBy: "admin" });
    expect(sent.body.delivery.pushed + sent.body.delivery.inboxOnly).toBeGreaterThanOrEqual(2);
    expect((await call("GET", "/v1/push/inbox", undefined, a.H)).body.items[0].path).toBe(
      "https://example.com/duyuru",
    );
    expect(
      (
        await call("POST", "/v1/admin/push/campaigns", {
          title: "x",
          body: "y",
          url: "http://insecure.example",
        })
      ).status,
    ).toBe(422);

    const at = new Date(Date.now() + 3_600_000).toISOString();
    const sch = await call("POST", "/v1/admin/push/campaigns", {
      tier: "important",
      title: "Sonra",
      body: "Planlı",
      audience: {},
      sendAt: at,
    });
    expect(sch.body.state).toBe("scheduled");
    const list = await call("GET", "/v1/admin/push/campaigns?state=scheduled");
    expect(list.body.items.map((c: Rec) => c.id)).toContain(sch.body.id);
    expect((await call("POST", `/v1/admin/push/campaigns/${sch.body.id}/cancel`)).body.state).toBe(
      "cancelled",
    );
    expect((await call("POST", `/v1/admin/push/campaigns/${sch.body.id}/cancel`)).status).toBe(409);
    expect((await call("GET", `/v1/admin/push/campaigns/${sch.body.id}`)).body.state).toBe("cancelled");
    expect((await call("GET", "/v1/admin/push/campaigns/nope")).status).toBe(404);
  });

  it("composer refuses a story that fails the legal gate, explain tells why", async () => {
    const row = app.ada.sqlite
      .prepare("SELECT id, short_id FROM stories WHERE state = 'visible' LIMIT 1")
      .get() as { id: string; short_id: string };
    app.ada.sqlite.prepare("UPDATE stories SET sensitive_class = 'crime-private' WHERE id = ?").run(row.id);
    const r = await call("POST", "/v1/admin/push/campaigns", {
      title: "x",
      body: "y",
      story: row.short_id,
      audience: {},
    });
    expect(r.status).toBe(451);
    expect(r.body.error.details.reasons.some((x: string) => x.startsWith("sensitive:"))).toBe(true);
    const ex = await call("GET", `/v1/admin/push/explain/${row.short_id}`);
    expect(ex.status).toBe(200);
    expect(ex.body.verdict.blocked.length).toBeGreaterThan(0);
    expect((await call("GET", "/v1/admin/push/explain/zzzzzzzz")).status).toBe(404);
    app.ada.sqlite.prepare("UPDATE stories SET sensitive_class = NULL WHERE id = ?").run(row.id);
  });

  it("templates: create, update, list, delete", async () => {
    const c = await call("POST", "/v1/admin/push/templates", {
      name: "Elektrik kesintisi",
      tier: "important",
      title: "Elektrik kesintisi",
      body: "{ilçe} için planlı kesinti",
    });
    expect(c.status).toBe(201);
    const u = await call("PUT", `/v1/admin/push/templates/${c.body.id}`, {
      name: "Elektrik",
      tier: "important",
      title: "T",
      body: "B",
    });
    expect(u.body.name).toBe("Elektrik");
    expect((await call("GET", "/v1/admin/push/templates")).body.items).toHaveLength(1);
    expect((await call("DELETE", `/v1/admin/push/templates/${c.body.id}`)).status).toBe(204);
    expect((await call("DELETE", `/v1/admin/push/templates/${c.body.id}`)).status).toBe(404);
  });

  it("OpenAPI lists the push routes", async () => {
    const spec = (await app.inject({ method: "GET", url: "/docs/json" })).json();
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining(["/v1/admin/push/overview", "/v1/push/inbox", "/v1/push/settings"]),
    );
  });
});
