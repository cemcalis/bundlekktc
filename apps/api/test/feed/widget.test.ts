import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { WidgetTopSchema } from "../../src/modules/feed/widget";
import { WidgetBriefingSchema } from "../../src/modules/feed/widget-briefing";
import { WidgetMarketsSchema } from "../../src/modules/feed/widget-markets";
import { SqliteSnapshotStore } from "../../src/modules/services/store";
import { makeSeededApp, NOW } from "./helpers";

let ctx: Awaited<ReturnType<typeof makeSeededApp>>;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  ctx = await makeSeededApp();
});
afterAll(async () => {
  vi.useRealTimers();
  await ctx.close();
});

const get = (url: string, headers: Record<string, string> = {}) =>
  ctx.app.inject({ method: "GET", url, headers });

describe("GET /v1/widget/top", () => {
  it("returns a valid, tiny, cacheable payload", async () => {
    const r = await get("/v1/widget/top");
    expect(r.statusCode).toBe(200);
    const body = WidgetTopSchema.parse(r.json());
    expect(body.items.length).toBe(5);
    expect(Buffer.byteLength(r.body)).toBeLessThan(8 * 1024);
    expect(r.headers["cache-control"]).toMatch(/max-age=60/);
    expect(r.headers.etag).toBeTruthy();
    for (const i of body.items) {
      expect(i.link).toMatch(/^ada:\/\/story\/[a-z0-9]{8}$/);
      expect(i.web).toMatch(/^https:\/\//);
      expect(i.title.length).toBeLessThanOrEqual(110);
    }
    expect(body.hub).toBe("ada://haber-merkezi");
  });

  it("answers 304 for a matching ETag", async () => {
    let status = 0;
    for (let i = 0; i < 3 && status !== 304; i++) {
      const a = await get("/v1/widget/top");
      status = (await get("/v1/widget/top", { "if-none-match": String(a.headers.etag) })).statusCode;
    }
    expect(status).toBe(304);
  });

  it("honours n, lang and img=0, and stays under 8 kB at n=8", async () => {
    const r = await get("/v1/widget/top?n=8&lang=en&img=0");
    const body = WidgetTopSchema.parse(r.json());
    expect(body.items.length).toBe(8);
    expect(body.locale).toBe("en");
    expect(body.items.every((i) => i.image === null)).toBe(true);
    expect(Buffer.byteLength(r.body)).toBeLessThan(8 * 1024);
    const one = WidgetTopSchema.parse((await get("/v1/widget/top?n=1")).json());
    expect(one.items.length).toBe(1);
  });

  it("filters by category and rejects bad input", async () => {
    const r = await get("/v1/widget/top?category=spor&n=3");
    const body = WidgetTopSchema.parse(r.json());
    expect(body.items.every((i) => i.category === "spor")).toBe(true);
    expect((await get("/v1/widget/top?n=99")).statusCode).toBe(400);
    expect((await get("/v1/widget/top?district=nowhere")).statusCode).toBe(400);
  });

  it("defaults to Turkish", async () => {
    const body = WidgetTopSchema.parse((await get("/v1/widget/top")).json());
    expect(body.locale).toBe("tr");
  });
});

describe("GET /v1/widget (kinds)", () => {
  const ids = (b: { items: { id: string }[] }) => b.items.map((i) => i.id);

  it("keeps kind=top as the default and adds the briefing link", async () => {
    const a = WidgetTopSchema.parse((await get("/v1/widget/top")).json());
    const b = WidgetTopSchema.parse((await get("/v1/widget?kind=top")).json());
    expect(a.kind).toBe("top");
    expect(ids(b)).toEqual(ids(a));
    expect(a.briefing).toBe("ada://ozet");
  });

  it("trending returns 3 distinct stories", async () => {
    const r = await get("/v1/widget?kind=trending");
    const body = WidgetTopSchema.parse(r.json());
    expect(body.kind).toBe("trending");
    expect(body.items.length).toBe(3);
    expect(new Set(ids(body)).size).toBe(3);
    expect(Buffer.byteLength(r.body)).toBeLessThan(8 * 1024);
  });

  it("popular and updates return valid lists; updates is newest first", async () => {
    const pop = WidgetTopSchema.parse((await get("/v1/widget?kind=popular")).json());
    const upd = WidgetTopSchema.parse((await get("/v1/widget?kind=updates&n=6")).json());
    expect(pop.kind).toBe("popular");
    expect(pop.items.length).toBe(5);
    expect(upd.kind).toBe("updates");
    expect(upd.items.length).toBe(6);
    const times = upd.items.map((i) => Date.parse(i.at));
    expect(times).toEqual([...times].sort((x, y) => y - x));
  });

  it("rejects an unknown kind and answers 304 for a matching ETag on a kind", async () => {
    expect((await get("/v1/widget?kind=bogus")).statusCode).toBe(400);
    let status = 0;
    for (let i = 0; i < 3 && status !== 304; i++) {
      const a = await get("/v1/widget?kind=updates");
      status = (await get("/v1/widget?kind=updates", { "if-none-match": String(a.headers.etag) })).statusCode;
    }
    expect(status).toBe(304);
  });

  it("markets: empty (never invented) without snapshots, real rates with them", async () => {
    const empty = WidgetMarketsSchema.parse((await get("/v1/widget?kind=markets")).json());
    expect(empty.rates).toEqual([]);
    expect(empty.stale).toBe(true);
    expect(empty.asOf).toBeNull();

    const store = new SqliteSnapshotStore(ctx.app.ada.sqlite);
    const fetchedAt = new Date(NOW.getTime() - 5 * 60_000).toISOString();
    const base = {
      source: "test",
      fetchedAt,
      validUntil: fetchedAt,
      failures: 0,
      lastError: null,
      stale: false,
    };
    await store.put({
      ...base,
      kind: "fx",
      key: "all",
      data: {
        provider: "tcmb",
        asOf: "2026-12-05",
        bulletin: null,
        rates: [
          { code: "USD", buy: 42, sell: 42.2, mid: 42.1, changePct: 0.3 },
          { code: "EUR", buy: 49, sell: 49.2, mid: 49.1, changePct: null },
          { code: "GBP", buy: 55, sell: 55.2, mid: 55.1, changePct: 0.1 },
        ],
      },
    });
    await store.put({
      ...base,
      kind: "gold",
      key: "all",
      data: { items: [{ kind: "gram", buy: null, sell: 5400.5, changePct: -0.4 }] },
    });
    const r = await get("/v1/widget?kind=markets");
    const body = WidgetMarketsSchema.parse(r.json());
    expect(body.rates.map((x) => x.code)).toEqual(["USD", "EUR", "XAU"]);
    expect(body.rates[0]).toMatchObject({ value: 42.1, changePct: 0.3, label: "Dolar" });
    expect(body.rates[2]).toMatchObject({ value: 5400.5, changePct: -0.4 });
    expect(body.stale).toBe(false);
    expect(body.briefing).toBe("ada://ozet");
    expect(body.link).toBe("ada://rehber/fx");
    expect(Buffer.byteLength(r.body)).toBeLessThan(1024);
    expect(r.headers.etag).toBeTruthy();
    expect(r.headers["cache-control"]).toMatch(/max-age=60/);
  });

  it("briefing: no edition means an empty list, a published one shows its 3 headlines", async () => {
    const none = WidgetBriefingSchema.parse((await get("/v1/widget?kind=briefing")).json());
    expect(none.items).toEqual([]);
    expect(none.edition).toBeNull();
    expect(none.briefing).toBe("ada://ozet");

    const items = [1, 2, 3, 4].map((i) => ({
      storyShortId: `abcd000${i}`,
      headline: `Başlık ${i}`,
      line: "x",
    }));
    ctx.app.ada.sqlite
      .prepare(
        `INSERT INTO digests (id, date, edition, state, title, script, items, whatsapp_text, published_at, created_at, updated_at)
         VALUES ('d1', ?, 'morning', 'published', 'Sabah özeti', '', ?, '', ?, ?, ?)`,
      )
      .run(
        "2026-11-26",
        JSON.stringify(items),
        "2026-11-26T05:00:00.000Z",
        "2026-11-26T05:00:00.000Z",
        "2026-11-26T05:00:00.000Z",
      );
    const r = await get("/v1/widget?kind=briefing");
    const body = WidgetBriefingSchema.parse(r.json());
    expect(body.edition).toBe("morning");
    expect(body.title).toBe("Sabah özeti");
    expect(body.items.length).toBe(3);
    expect(body.items[0]).toEqual({ headline: "Başlık 1", link: "ada://story/abcd0001" });
    expect(Buffer.byteLength(r.body)).toBeLessThan(1024);
  });
});
