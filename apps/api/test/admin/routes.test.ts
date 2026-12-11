import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type App, buildApp } from "../../src/app";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { resetAdminAuthLimiter } from "../../src/modules/admin/auth";

// biome-ignore lint/suspicious/noExplicitAny: loosely typed JSON in tests
type Rec = Record<string, any>;
const TOKEN = "test-admin-token-0123456789";
const H = { authorization: `Bearer ${TOKEN}` };

describe("admin api (routes)", () => {
  let app: App;
  const j = async (
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    url: string,
    payload?: unknown,
    headers = H,
  ) => {
    const res = await app.inject({
      method,
      url,
      headers,
      ...(payload === undefined ? {} : { payload: payload as never }),
    });
    return {
      status: res.statusCode,
      body: res.body ? (JSON.parse(res.body) as Rec) : {},
      headers: res.headers,
    };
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

  it("401 without or with a wrong token, no-store, 200 with the right one", async () => {
    expect((await j("GET", "/v1/admin/sources", undefined, {} as never)).status).toBe(401);
    expect((await j("GET", "/v1/admin/sources", undefined, { authorization: "Bearer nope" })).status).toBe(
      401,
    );
    const ok = await j("GET", "/v1/admin/me");
    expect(ok.status).toBe(200);
    expect(ok.headers["cache-control"]).toContain("no-store");
  });

  it("OpenAPI lists the admin routes with their tags", async () => {
    const spec = (await app.inject({ method: "GET", url: "/docs/json" })).json();
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining(["/v1/admin/sources", "/v1/admin/election", "/v1/takedowns"]),
    );
    expect(spec.paths["/v1/admin/sources"].get.tags).toContain("admin-sources");
  });

  it("locks out an IP after repeated failed tokens", async () => {
    for (let i = 0; i < 10; i++) await j("GET", "/v1/admin/me", undefined, { authorization: "Bearer bad" });
    const r = await j("GET", "/v1/admin/me");
    expect(r.status).toBe(429);
  });

  it("sources list carries health; patch persists; AI hard blockers refuse", async () => {
    const list = await j("GET", "/v1/admin/sources?q=demo");
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThanOrEqual(6);
    expect(list.body.items[0]).toHaveProperty("health");
    const p = await j("PATCH", "/v1/admin/sources/demo-gazete", { weight: 0.4, reason: "test" });
    expect(p.status).toBe(200);
    expect(p.body.source.weight).toBe(0.4);
    const full = await j("PATCH", "/v1/admin/sources/demo-gazete", { content: { mode: "full" } });
    expect(full.status).toBeGreaterThanOrEqual(400);
    const log = await j("GET", "/v1/admin/moderation-log?action=source.patch");
    expect(log.body.items.length).toBeGreaterThan(0);
  });

  it("bulk AI enable returns a report with skip reasons and survives a re-sync", async () => {
    const dry = await j("POST", "/v1/admin/sources/bulk/enable-ai", { dryRun: true });
    expect(dry.status).toBe(200);
    expect(dry.body.dryRun).toBe(true);
    const rep = await j("POST", "/v1/admin/sources/bulk/enable-ai", {});
    expect(rep.status).toBe(200);
    expect(rep.body).toHaveProperty("enabled");
    expect(Array.isArray(rep.body.skipped)).toBe(true);
    for (const s of rep.body.skipped) expect(s.reason).toBeTruthy();
    const again = await j("POST", "/v1/admin/sources/bulk/enable-ai", {});
    expect(again.body.enabled).toHaveLength(0);
  });

  it("election toggle is logged and reflected by /v1/config", async () => {
    const before = await app.inject({ method: "GET", url: "/v1/config" });
    expect(before.json().features.electionMode).toBe(false);
    const on = await j("PUT", "/v1/admin/election", {
      enabled: true,
      banner: "Secim doneminde siyasi icerik kisitlidir.",
      reason: "test",
    });
    expect(on.status).toBe(200);
    expect(on.body.enabled).toBe(true);
    const cfg = (await app.inject({ method: "GET", url: "/v1/config" })).json();
    expect(cfg.features.electionMode).toBe(true);
    expect(cfg.electionBanner).toBeTruthy();
    const off = await j("PUT", "/v1/admin/election", { enabled: false });
    expect(off.body.enabled).toBe(false);
    expect((await app.inject({ method: "GET", url: "/v1/config" })).json().features.electionMode).toBe(false);
    const log = await j("GET", "/v1/admin/moderation-log?subjectKind=setting");
    expect(log.body.items.map((x: Rec) => x.action)).toEqual(
      expect.arrayContaining(["election.on", "election.off"]),
    );
  });

  it("takedown flow: public intake (24 h), apply interim measure, decide; corrections public", async () => {
    const intake = await app.inject({
      method: "POST",
      url: "/v1/takedowns",
      payload: {
        requesterName: "Ayse Yilmaz",
        requesterEmail: "ayse@example.com",
        sourceId: "demo-portal",
        scope: ["remove_source"],
        message: "Lutfen iceriklerimizi kaldirin, yayin hakkimiz bize aittir.",
        affirmAuthority: true,
      },
    });
    expect(intake.statusCode).toBe(201);
    const ack = intake.json();
    expect(Date.parse(ack.interimMeasureBy) - Date.parse(ack.receivedAt)).toBe(24 * 3600_000);
    const q = await j("GET", "/v1/admin/takedowns?open=true");
    expect(q.body.items.map((t: Rec) => t.id)).toContain(ack.id);
    const applied = await j("POST", `/v1/admin/takedowns/${ack.id}/apply`);
    expect(applied.status).toBe(200);
    expect(applied.body.report).toBeTruthy();
    const src = (await j("GET", "/v1/admin/sources/demo-portal")).body;
    expect(src.source.status).toBe("taken_down");
    const hiddenCount = app.ada.sqlite
      .prepare("SELECT COUNT(*) AS n FROM articles WHERE source_id = 'demo-portal' AND state = 'taken_down'")
      .get() as { n: number };
    expect(hiddenCount.n).toBeGreaterThan(0);
    const res = await j("POST", `/v1/admin/takedowns/${ack.id}/resolve`, {
      outcome: "decided",
      decision: "Kaynak kaldirildi, yayinci bilgilendirildi.",
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("decided");
    // a taken-down source cannot be resumed by accident
    const resume = await j("POST", "/v1/admin/sources/demo-portal/resume", {});
    expect(resume.status).toBe(409);
    // re-enabling AI on a taken-down source is refused
    const ai = await j("PATCH", "/v1/admin/sources/demo-portal", { license: { aiProcessing: "excerpt" } });
    expect(ai.status).toBeGreaterThanOrEqual(400);

    const c = await j("POST", "/v1/admin/corrections", {
      subjectKind: "story",
      whatChanged: "Baslik duzeltildi",
      reason: "yanlis isim",
      subjectPath: "/haber/x-abcd1234",
      isPublic: true,
    });
    expect(c.status).toBe(201);
    const pub = await app.inject({ method: "GET", url: "/v1/corrections" });
    expect(pub.statusCode).toBe(200);
    expect(pub.json().items.length).toBeGreaterThan(0);
  });

  it("story moderation: pin, headline override, hide/unhide, merge validation", async () => {
    const list = await j("GET", "/v1/admin/stories?limit=5&state=visible");
    expect(list.body.items.length).toBeGreaterThan(1);
    const [a, b] = list.body.items as { id: string; shortId: string }[];
    const pin = await j("POST", `/v1/admin/stories/${a!.shortId}/actions`, { type: "pin", hours: 6 });
    expect(pin.status).toBe(200);
    const head = await j("POST", `/v1/admin/stories/${a!.shortId}/actions`, {
      type: "headline",
      headline: "Nötr başlık denemesi",
      reason: "tarafsiz",
    });
    expect(head.status).toBe(200);
    const hide = await j("POST", `/v1/admin/stories/${b!.shortId}/actions`, { type: "hide", reason: "test" });
    expect(hide.status).toBe(200);
    const feed = await app.inject({ method: "GET", url: "/v1/feed/stories?region=kktc" });
    expect(JSON.stringify(feed.json())).not.toContain(b!.shortId);
    expect((await j("POST", `/v1/admin/stories/${b!.shortId}/actions`, { type: "unhide" })).status).toBe(200);
    expect(
      (await j("POST", `/v1/admin/stories/${a!.shortId}/merge`, { into: a!.shortId })).status,
    ).toBeGreaterThanOrEqual(400);
    expect((await j("GET", `/v1/admin/stories/${a!.shortId}`)).status).toBe(200);
  });

  it("settings kv, health board, analytics, sponsors, digests, social queue respond", async () => {
    expect((await j("PUT", "/v1/admin/settings/ui.note", { value: { a: 1 } })).status).toBe(200);
    expect(
      (await j("PUT", "/v1/admin/settings/election.mode", { value: true })).status,
    ).toBeGreaterThanOrEqual(400);
    const health = await j("GET", "/v1/admin/health");
    expect(health.status).toBe(200);
    expect(health.body.ingest.sources).toBeGreaterThan(0);
    expect(health.body.ai).toHaveProperty("budgetUsd");
    expect(health.body.db.tableCounts.stories).toBeGreaterThan(0);
    expect((await j("GET", "/v1/admin/analytics/overview")).status).toBe(200);
    expect((await j("GET", "/v1/admin/analytics/shares")).status).toBe(200);
    expect((await j("GET", "/v1/admin/analytics/retention")).status).toBe(200);
    const sp = await j("POST", "/v1/admin/sponsors", {
      name: "Acme",
      targetUrl: "https://example.com",
      placement: "feed-card",
      creative: { headline: "Merhaba" },
    });
    expect(sp.status).toBe(201);
    expect(JSON.stringify(sp.body)).toContain("Sponsorlu");
    const ev = await app.inject({
      method: "POST",
      url: `/v1/sponsors/${sp.body.id}/events`,
      payload: { kind: "impression" },
    });
    expect(ev.statusCode).toBe(202);
    expect((await j("GET", "/v1/admin/digests")).status).toBe(200);
    expect((await j("GET", "/v1/admin/social/posts")).status).toBe(200);
    expect((await j("GET", "/v1/admin/reports")).status).toBe(200);
  });
});

describe("admin disabled", () => {
  it("answers 401 on every admin route when ADA_ADMIN_TOKEN is unset", async () => {
    const db = await createTestDb();
    const app = await buildApp({ db, config: { NODE_ENV: "test" } });
    await app.ready();
    resetAdminAuthLimiter();
    const res = await app.inject({
      method: "GET",
      url: "/v1/admin/sources",
      headers: { authorization: "Bearer anything-at-all-123456" },
    });
    expect(res.statusCode).toBe(401);
    await app.close();
  });
});
