import { describe, expect, it } from "vitest";
import { MemorySnapshotStore } from "../../src/modules/services/store";
import { fx, happyRoutes, makeApp, NOW } from "./helpers";

describe("services routes (offline)", () => {
  it("serves every route with contract-shaped payloads", async () => {
    const { app } = await makeApp(happyRoutes());
    const get = async (u: string) => {
      const r = await app.inject({ method: "GET", url: u });
      expect(r.statusCode, `${u}: ${r.body.slice(0, 200)}`).toBe(200);
      return r.json();
    };
    const w = await get("/v1/services/weather?district=lefkosa");
    expect(w.current.condition).toBe("partly-cloudy");
    expect(w.stale).toBe(false);
    const f = await get("/v1/services/fx");
    expect(f.rates.map((r: { code: string }) => r.code)).toEqual(["USD", "EUR", "GBP", "CHF"]);
    expect(f.source).toContain("TCMB 2026-11-25");
    const fAll = await get("/v1/services/fx?codes=all");
    expect(fAll.rates.map((r: { code: string }) => r.code)).toEqual(
      expect.arrayContaining(["JPY", "CNY", "RUB"]),
    );
    const g = await get("/v1/services/gold");
    expect(g.items.map((i: { kind: string }) => i.kind)).toEqual([
      "gram",
      "ceyrek",
      "yarim",
      "tam",
      "ons-usd",
    ]);
    expect(g.source).toContain("indicative");
    const p = await get("/v1/services/prayer?district=girne");
    expect(p.times.ogle).toMatch(/^\d\d:\d\d$/);
    const ph = await get("/v1/services/pharmacies?district=girne&date=2026-11-26");
    expect(ph.items.length).toBe(3);
    expect(ph.stale).toBe(false);
    expect((await get("/v1/services/holidays?year=2027")).items.length).toBeGreaterThan(10);
    expect((await get("/v1/services/emergency")).items.length).toBeGreaterThan(3);
    expect((await get("/v1/services/outages")).items).toEqual([]);
    expect((await get("/v1/services/links")).outages.topicHint.topic).toBe("kesinti");
    const o = await get("/v1/services/overview?district=lefkosa");
    expect(o.degraded).toEqual([]);
    expect(o.weather.tempC).toBeCloseTo(20.1, 1);
    expect(o.pharmacies.count).toBe(3);
    expect(o.prayer.next.name).toBe("ogle");
    await app.close();
  });

  it("sets cache headers and answers 304 on a matching ETag", async () => {
    const { app } = await makeApp(happyRoutes());
    const r1 = await app.inject({ method: "GET", url: "/v1/services/emergency" });
    expect(r1.headers["cache-control"]).toContain("stale-while-revalidate");
    const r2 = await app.inject({
      method: "GET",
      url: "/v1/services/emergency",
      headers: { "if-none-match": String(r1.headers.etag) },
    });
    expect(r2.statusCode).toBe(304);
    await app.close();
  });

  it("validates the district query", async () => {
    const { app } = await makeApp(happyRoutes());
    const r = await app.inject({ method: "GET", url: "/v1/services/weather?district=atlantis" });
    expect(r.statusCode).toBe(400);
    await app.close();
  });

  it("serves the stale snapshot with stale=true when the upstream fails", async () => {
    const routes = happyRoutes();
    let down = false;
    const met = routes["api.met.no"] as () => ReturnType<(typeof routes)[string]>;
    routes["api.met.no"] = () => (down ? new Error("ECONNRESET") : met());
    const { app, clock } = await makeApp(routes);
    const ok = (await app.inject({ method: "GET", url: "/v1/services/weather?district=lefkosa" })).json();
    expect(ok.stale).toBe(false);
    down = true;
    clock.advance(2 * 3600_000); // snapshot expired
    const r = await app.inject({ method: "GET", url: "/v1/services/weather?district=lefkosa" });
    expect(r.statusCode).toBe(200);
    expect(r.json().stale).toBe(true);
    expect(r.json().fetchedAt).toBe(ok.fetchedAt);
    expect(r.headers["cache-control"]).toContain("max-age=30");
    await app.close();
  });

  it("returns 503 with the error envelope when there is no snapshot and the upstream is down", async () => {
    const routes = happyRoutes();
    routes["api.met.no"] = () => new Error("ENOTFOUND");
    const { app } = await makeApp(routes);
    const r = await app.inject({ method: "GET", url: "/v1/services/weather?district=girne" });
    expect(r.statusCode).toBe(503);
    expect(r.json().error.code).toBe("unavailable");
    await app.close();
  });

  it("falls back to ECB when TCMB is down", async () => {
    const routes = happyRoutes();
    routes["tcmb.gov.tr/kurlar/today.xml"] = () => ({ status: 503 });
    routes["ecb.europa.eu"] = () => ({ body: fx("ecb-daily.xml") });
    const { app } = await makeApp(routes);
    const r = (await app.inject({ method: "GET", url: "/v1/services/fx" })).json();
    expect(r.source).toContain("ECB");
    expect(r.rates[0].buy).toBeNull();
    await app.close();
  });

  it("degrades pharmacies to an empty stale list (link-out) when KTEB is unreachable", async () => {
    const routes = happyRoutes();
    routes["kteb.org"] = () => new Error("timeout");
    const { app } = await makeApp(routes);
    const r = (await app.inject({ method: "GET", url: "/v1/services/pharmacies?district=lefkosa" })).json();
    expect(r.items).toEqual([]);
    expect(r.stale).toBe(true);
    expect(r.sourceUrl).toContain("kteb.org");
    const o = (await app.inject({ method: "GET", url: "/v1/services/overview?district=lefkosa" })).json();
    expect(o.weather).not.toBeNull();
    await app.close();
  });

  it("admin-entered pharmacies override the scraped list", async () => {
    const { app } = await makeApp(happyRoutes());
    const item = {
      name: "TEST ECZANESİ",
      district: "girne",
      address: "Girne",
      phone: null,
      lat: null,
      lon: null,
      from: null,
      to: null,
      note: null,
    };
    const bad = await app.inject({
      method: "POST",
      url: "/v1/admin/services/pharmacies",
      payload: { date: "2026-11-26", items: [item] },
    });
    expect(bad.statusCode).toBe(401);
    const ok = await app.inject({
      method: "POST",
      url: "/v1/admin/services/pharmacies",
      headers: { authorization: `Bearer ${"t".repeat(20)}` },
      payload: { date: "2026-11-26", items: [item] },
    });
    expect(ok.statusCode).toBe(200);
    const r = (
      await app.inject({ method: "GET", url: "/v1/services/pharmacies?district=girne&date=2026-11-26" })
    ).json();
    expect(r.items.map((i: { name: string }) => i.name)).toEqual(["TEST ECZANESİ"]);
    expect(r.source).toContain("Admin");
    await app.close();
  });

  it("refreshes only after the Expires-derived TTL and sends If-Modified-Since afterwards", async () => {
    const { app, clock, calls } = await makeApp(happyRoutes());
    const url = "/v1/services/weather?district=lefkosa";
    await app.inject({ method: "GET", url });
    await app.inject({ method: "GET", url });
    expect(calls.filter((c) => c.url.includes("api.met.no")).length).toBe(1);
    clock.advance(25 * 60_000);
    await app.inject({ method: "GET", url });
    const met = calls.filter((c) => c.url.includes("api.met.no"));
    expect(met.length).toBe(2);
    expect(met[1]?.lastModified).toBe("Thu, 26 Nov 2026 08:50:00 GMT");
    expect(NOW).toBeGreaterThan(0);
    await app.close();
  });

  it("round-trips snapshots through the SQLite store", async () => {
    const { createDb } = await import("../../src/db");
    const { SqliteSnapshotStore } = await import("../../src/modules/services/store");
    const db = createDb(":memory:");
    const s = new SqliteSnapshotStore(db.sqlite);
    await s.put({
      kind: "fx",
      key: "all",
      data: { a: 1 },
      source: "t",
      fetchedAt: "2026-01-01T00:00:00.000Z",
      validUntil: "2026-01-01T00:15:00.000Z",
      failures: 0,
      lastError: null,
      stale: false,
    });
    expect((await s.get<{ a: number }>("fx", "all"))?.data.a).toBe(1);
    const f = await s.markFailure("fx", "all", "boom");
    expect(f?.failures).toBe(1);
    expect(f?.stale).toBe(true);
    expect(await s.get("fx", "nope")).toBeNull();
    db.close();
    void MemorySnapshotStore;
  });
});
