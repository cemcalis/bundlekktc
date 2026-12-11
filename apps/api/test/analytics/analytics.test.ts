import type { EventBatch } from "@ada/shared";
import Fastify from "fastify";
import { serializerCompiler, validatorCompiler } from "fastify-type-provider-zod";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config";
import type { AdaDb } from "../../src/db";
import { createTestDb, seedDemo } from "../../src/db/testing";
import { fakeClock } from "../../src/lib/time";
import analyticsPlugin, {
  actorHashOf,
  channelAttribution,
  classifyChannel,
  cleanProps,
  dailySalt,
  getDailyMetrics,
  kktcDayOf,
  normalizeSearchQuery,
  recordEvents,
  rollupDaily,
  runRetention,
  topSearchQueries,
  topStories,
  trackServerEvent,
} from "../../src/modules/analytics";
import { type Deps, noopLogger } from "../../src/modules/content/types";

process.env.ADA_ANALYTICS_SECRET = "test-secret-test-secret-123456";
const T0 = Date.parse("2026-11-26T09:00:00.000Z");

let db: AdaDb;
let clock: ReturnType<typeof fakeClock>;
let deps: Deps;
beforeAll(async () => {
  db = await createTestDb();
  seedDemo(db, { now: new Date(T0) });
});
afterAll(() => db.close());
beforeEach(() => {
  db.sqlite.prepare("DELETE FROM analytics_events_raw").run();
  db.sqlite.prepare("DELETE FROM analytics_daily").run();
  clock = fakeClock(T0);
  deps = { db, config: { ...loadConfig(), NODE_ENV: "test" }, clock, log: noopLogger };
});

const iso = (ms: number) => new Date(ms).toISOString();
const batch = (
  events: { name: string; props?: Record<string, unknown>; at?: number }[],
  id = "analytics-id-aaaaaaaa",
  session = "session-1",
): EventBatch =>
  ({
    analyticsId: id,
    sessionId: session,
    platform: "ios",
    events: events.map((e) => ({ name: e.name, at: iso(e.at ?? clock.now()), props: e.props ?? {} })),
  }) as EventBatch;

describe("privacy of ingestion", () => {
  it("hashes the actor with a daily salt: stable within a day, unlinkable across days, never raw", () => {
    recordEvents(deps, batch([{ name: "app_open" }]));
    recordEvents(deps, batch([{ name: "feed_view", props: { surface: "home" } }]));
    clock.advance(86_400_000);
    recordEvents(deps, batch([{ name: "app_open" }]));
    const hashes = db.sqlite
      .prepare("SELECT actor_hash, session_hash, day FROM analytics_events_raw ORDER BY created_at, id")
      .all() as { actor_hash: string; session_hash: string; day: string }[];
    expect(hashes).toHaveLength(3);
    expect(hashes[0]?.actor_hash).toBe(hashes[1]?.actor_hash);
    expect(hashes[2]?.actor_hash).not.toBe(hashes[0]?.actor_hash);
    expect(hashes[0]?.actor_hash).toBe(
      actorHashOf(process.env.ADA_ANALYTICS_SECRET as string, "analytics-id-aaaaaaaa", "2026-11-26"),
    );
    expect(hashes[0]?.actor_hash).toMatch(/^[0-9a-f]{64}$/);
    const dump = JSON.stringify(db.sqlite.prepare("SELECT * FROM analytics_events_raw").all());
    expect(dump.includes("analytics-id-aaaaaaaa")).toBe(false);
    expect(dump.includes("session-1")).toBe(false);
    expect(dailySalt("s".repeat(16), "2026-11-26")).not.toBe(dailySalt("s".repeat(16), "2026-11-27"));
  });

  it("keeps only whitelisted props with strict shapes and drops events with bad values", () => {
    const n = recordEvents(
      deps,
      batch([
        {
          name: "story_open",
          props: {
            shortId: "abcd1234",
            surface: "home",
            position: 3,
            email: "a@b.c",
            note: "free text here",
          },
        },
        { name: "story_open", props: { shortId: "this is free text" } },
        { name: "story_open", props: { position: 1.5 } },
        { name: "share", props: { storyId: "abcd1234", target: "whatsapp" } },
        { name: "share", props: { storyId: "abcd1234", target: "my-secret-app" } },
      ]),
    );
    expect(n).toBe(2);
    const rows = db.sqlite.prepare("SELECT name, props FROM analytics_events_raw ORDER BY rowid").all() as {
      name: string;
      props: string;
    }[];
    expect(JSON.parse(rows[0]?.props ?? "{}")).toEqual({ shortId: "abcd1234", surface: "home", position: 3 });
    expect(rows[0]?.props.includes("a@b.c")).toBe(false);
    expect(cleanProps("story_open", { q: "text" })?.props).toEqual({});
  });

  it("no ip or user agent column exists", () => {
    const cols = (
      db.sqlite.prepare("PRAGMA table_info(analytics_events_raw)").all() as { name: string }[]
    ).map((c) => c.name);
    expect(cols.some((c) => /ip|agent|ua/i.test(c))).toBe(false);
  });

  it("search queries: normalized, counted in aggregate only, unsafe ones refused", () => {
    expect(normalizeSearchQuery("  Kıbrıs  SEÇİM ")).toBe("kibris secim");
    for (const bad of [
      "a@b.com",
      "0533 123 45 67",
      "https://x.y/z",
      "çok uzun bir arama sorgusu yazıyorum buraya",
      "x",
      "ali veli ahmet mehmet ayse",
    ]) {
      expect(normalizeSearchQuery(bad), bad).toBeNull();
    }
    recordEvents(
      deps,
      batch([
        { name: "search", props: { q: "Girne Eczane" } },
        { name: "search", props: { q: "girne eczane" } },
        { name: "search", props: { q: "0533 123 45 67" } },
      ]),
    );
    expect(
      JSON.stringify(db.sqlite.prepare("SELECT props FROM analytics_events_raw").all()).includes("girne"),
    ).toBe(false);
    const day = "2026-11-26";
    expect(getDailyMetrics(deps, { from: day, to: day }, { metric: "search_query" })).toMatchObject([
      { dimValue: "girne eczane", count: 2 },
    ]);
    // k-anonymity for trending
    expect(topSearchQueries(deps, { from: day, to: day })).toEqual([]);
    recordEvents(deps, batch([{ name: "search", props: { q: "girne eczane" } }]));
    expect(topSearchQueries(deps, { from: day, to: day })).toEqual([{ query: "girne eczane", count: 3 }]);
    rollupDaily(deps, day); // rollup must not wipe search_query
    expect(topSearchQueries(deps, { from: day, to: day })).toHaveLength(1);
  });
});

describe("opt-out", () => {
  it("honors DNT and GPC on the route: nothing is stored", async () => {
    const app = Fastify({ logger: false });
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorate("config", deps.config);
    app.decorate("ada", db);
    await app.register(analyticsPlugin, { clock });
    await app.ready();
    const payload = batch([{ name: "app_open" }]);
    const ok = await app.inject({ method: "POST", url: "/v1/events", payload });
    expect(ok.json()).toEqual({ accepted: 1 });
    expect(ok.headers["cache-control"]).toBe("no-store");
    for (const h of [{ dnt: "1" }, { "sec-gpc": "1" }]) {
      const r = await app.inject({ method: "POST", url: "/v1/events", payload, headers: h });
      expect(r.json()).toEqual({ accepted: 0 });
    }
    expect((db.sqlite.prepare("SELECT COUNT(*) n FROM analytics_events_raw").get() as { n: number }).n).toBe(
      1,
    );
    const bad = await app.inject({
      method: "POST",
      url: "/v1/events",
      payload: { ...payload, analyticsId: "short" },
    });
    expect(bad.statusCode).toBe(422);
    await app.close();
  });
});

describe("day boundary in the KKTC zone", () => {
  it("assigns the KKTC civil day (EET winter, EEST summer, DST switch)", () => {
    const d = (s: string) => kktcDayOf(Date.parse(s));
    expect(d("2026-11-26T21:59:59Z")).toBe("2026-11-26"); // 23:59:59 EET
    expect(d("2026-11-26T22:00:00Z")).toBe("2026-11-27"); // 00:00 EET
    expect(d("2026-07-15T20:59:59Z")).toBe("2026-07-15"); // 23:59:59 EEST
    expect(d("2026-07-15T21:00:00Z")).toBe("2026-07-16"); // 00:00 EEST
    expect(d("2026-10-24T21:00:00Z")).toBe("2026-10-25"); // 00:00 EEST on the DST-end Sunday
    expect(d("2026-10-25T21:59:59Z")).toBe("2026-10-25"); // 23:59:59 EET (25 h day)
    expect(d("2026-10-25T22:00:00Z")).toBe("2026-10-26");
  });

  it("rolls events either side of KKTC midnight into different days", () => {
    const before = Date.parse("2026-11-26T21:30:00Z"); // 23:30 local
    const after = Date.parse("2026-11-26T22:30:00Z"); // 00:30 local next day
    clock.set(after + 60_000);
    recordEvents(
      deps,
      batch([
        { name: "story_open", at: before, props: { shortId: "aaaa1111" } },
        { name: "story_open", at: after, props: { shortId: "aaaa1111" } },
      ]),
    );
    rollupDaily(deps, "2026-11-26");
    rollupDaily(deps, "2026-11-27");
    const v = (day: string) =>
      getDailyMetrics(deps, { from: day, to: day }, { metric: "story_view" }).map((r) => r.count);
    expect(v("2026-11-26")).toEqual([1]);
    expect(v("2026-11-27")).toEqual([1]);
  });

  it("clamps absurd client timestamps to the receive time", () => {
    recordEvents(
      deps,
      batch([
        { name: "app_open", at: T0 - 30 * 86_400_000 },
        { name: "app_open", at: T0 + 3_600_000 },
      ]),
    );
    const days = db.sqlite.prepare("SELECT DISTINCT day FROM analytics_events_raw").all() as {
      day: string;
    }[];
    expect(days).toEqual([{ day: "2026-11-26" }]);
  });
});

describe("rollup", () => {
  it("aggregates views, shares per platform, summary opens, channels and approximate uniques", () => {
    const A = "analytics-id-aaaaaaaa";
    const B = "analytics-id-bbbbbbbb";
    const C = "analytics-id-cccccccc";
    recordEvents(
      deps,
      batch(
        [
          { name: "app_open", props: { utm_source: "WhatsApp" } },
          { name: "story_open", props: { shortId: "aaaa1111", category: "gundem" } },
          { name: "summary_expand", props: { storyId: "aaaa1111" } },
          { name: "share", props: { storyId: "aaaa1111", target: "whatsapp" } },
          { name: "outbound_click", props: { sourceId: "kibris-postasi", storyId: "aaaa1111" } },
        ],
        A,
        "s-a",
      ),
    );
    recordEvents(
      deps,
      batch(
        [
          { name: "story_open", props: { shortId: "aaaa1111" } },
          {
            name: "article_open",
            props: { shortId: "bbbb2222", sourceId: "kibris-postasi", category: "spor" },
          },
          { name: "share", props: { storyId: "aaaa1111", target: "facebook" } },
        ],
        B,
        "s-b",
      ),
    );
    recordEvents(
      deps,
      batch(
        [
          { name: "app_open", props: { utm_source: "instagram" } },
          { name: "story_open", props: { shortId: "cccc3333" } },
          { name: "feed_view", props: { surface: "home" } },
        ],
        C,
        "s-c",
      ),
    );
    rollupDaily(deps, "2026-11-26");
    rollupDaily(deps, "2026-11-26"); // idempotent
    const day = { from: "2026-11-26", to: "2026-11-26" };
    const get = (metric: string, dimValue?: string, channel?: string) =>
      getDailyMetrics(deps, day, {
        metric,
        ...(dimValue ? { dimValue } : {}),
        ...(channel ? { channel } : {}),
      });
    expect(get("story_view", "aaaa1111").reduce((s, r) => s + r.count, 0)).toBe(2);
    expect(get("story_view", "aaaa1111", "whatsapp")[0]).toMatchObject({ count: 1, uniques: 1 }); // session attribution
    expect(get("story_view", "aaaa1111", "direct")[0]?.count).toBe(1);
    expect(get("article_view", "bbbb2222")).toHaveLength(1);
    expect(get("source_view", "kibris-postasi")[0]?.count).toBe(1);
    expect(get("summary_open", "aaaa1111")[0]?.count).toBe(1);
    expect(
      get("share_platform")
        .map((r) => `${r.dimValue}:${r.count}`)
        .sort(),
    ).toEqual(["facebook:1", "whatsapp:1"]);
    expect(get("active_actors", undefined, "all")[0]).toMatchObject({ count: 3, uniques: 3 });
    expect(getDailyMetrics(deps, day, { metric: "category_view", dimValue: "gundem" })).toHaveLength(1);

    const ch = channelAttribution(deps, day);
    expect(ch.find((c) => c.channel === "whatsapp")).toMatchObject({ opens: 1, views: 1, shares: 1 });
    expect(ch.find((c) => c.channel === "instagram")).toMatchObject({ opens: 1, views: 1 });
    expect(ch.find((c) => c.channel === "direct")).toMatchObject({ views: 2, shares: 1 });
    const top = topStories(deps, day, 5);
    expect(top[0]).toMatchObject({ shortId: "aaaa1111", views: 2, shares: 2, summaryOpens: 1 });
  });

  it("classifies referrers", () => {
    expect(
      [
        "whatsapp",
        "WA",
        "l.facebook.com",
        "fb",
        "instagram",
        "ig_story",
        "google",
        "newsletter",
        "",
        undefined,
      ].map((s) => classifyChannel(s)),
    ).toEqual([
      "whatsapp",
      "whatsapp",
      "facebook",
      "facebook",
      "instagram",
      "instagram",
      "google",
      "other",
      "direct",
      "direct",
    ]);
  });

  it("server events do not count as actors", () => {
    expect(trackServerEvent(deps, "link_click", { channel: "whatsapp", storyId: "aaaa1111" })).toBe(true);
    expect(trackServerEvent(deps, "Bad Name", {})).toBe(false);
    rollupDaily(deps, "2026-11-26");
    expect(
      getDailyMetrics(deps, { from: "2026-11-26", to: "2026-11-26" }, { metric: "active_actors" }),
    ).toEqual([]);
    expect(
      getDailyMetrics(deps, { from: "2026-11-26", to: "2026-11-26" }, { metric: "link_click" }),
    ).toHaveLength(1);
  });
});

describe("retention", () => {
  it("purges raw rows older than 90 days, keeps aggregates", () => {
    recordEvents(deps, batch([{ name: "story_open", props: { shortId: "aaaa1111" } }]));
    rollupDaily(deps, "2026-11-26");
    db.sqlite
      .prepare(
        "INSERT INTO analytics_events_raw (id, day, at, actor_hash, session_hash, name, platform, props, created_at) VALUES ('old','2026-08-01','2026-08-01T00:00:00.000Z','h','s','app_open','ios','{}','2026-08-01T00:00:00.000Z')",
      )
      .run();
    const rep = runRetention(deps, new Date(T0));
    expect(rep.rawDeleted).toBe(1);
    expect((db.sqlite.prepare("SELECT COUNT(*) n FROM analytics_events_raw").get() as { n: number }).n).toBe(
      1,
    );
    rollupDaily(deps, "2026-08-01"); // raw gone: must not erase anything
    expect(
      getDailyMetrics(deps, { from: "2026-11-26", to: "2026-11-26" }, { metric: "story_view" }),
    ).toHaveLength(1);
  });
});
