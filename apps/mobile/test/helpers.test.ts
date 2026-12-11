import { LOCALES } from "@ada/shared";
import { describe, expect, it, vi } from "vitest";
import { createAppTranslator } from "../src/i18n/translator";
import { createBatcher, sanitizeProps, shouldRotateId } from "../src/lib/analytics-batcher";
import { resolveApiConfig, resolveApiUrl } from "../src/lib/api-url";
import { normalizeParams, qk, snapshotKey, stableKey } from "../src/lib/cache-keys";
import { formatRelative, isStale, withAlpha } from "../src/lib/format";
import { drain, enqueue, type OutboxOp } from "../src/lib/outbox";

describe("cache keys", () => {
  it("normalises params so equal queries share a key", () => {
    expect(qk.home({ region: "kktc", district: undefined })).toEqual(
      qk.home({ district: null, region: "kktc" }),
    );
    expect(normalizeParams({ b: 2, a: 1, c: "", d: undefined })).toEqual({ a: 1, b: 2 });
    expect(JSON.stringify(qk.stories("latest", { b: 1, a: 2 }))).toBe(
      JSON.stringify(qk.stories("latest", { a: 2, b: 1 })),
    );
  });
  it("builds stable snapshot keys", () => {
    expect(stableKey(["home", { region: "kktc", district: "girne" }])).toBe(
      "home:district=girne&region=kktc",
    );
    expect(snapshotKey.service("weather", { district: "girne" })).toBe("service:weather:district=girne");
    expect(snapshotKey.digest("morning")).toBe("digest:morning");
  });
  it("trims search text", () => {
    expect(qk.search("  kıbrıs ")).toEqual(qk.search("kıbrıs"));
  });
});

describe("api url", () => {
  const base = { dev: true, productionUrl: "https://api.example", platform: "ios" as const };
  it("prefers the explicit url (no trailing slash)", () => {
    expect(resolveApiUrl({ ...base, explicit: "https://x.test/" })).toBe("https://x.test");
  });
  it("derives the LAN host from Metro in development", () => {
    expect(resolveApiUrl({ ...base, hostUri: "192.168.1.5:8081" })).toBe("http://192.168.1.5:4000");
  });
  it("uses 10.0.2.2 on the Android emulator and the page host on web", () => {
    expect(resolveApiUrl({ ...base, platform: "android", hostUri: "localhost:8081" })).toBe(
      "http://10.0.2.2:4000",
    );
    expect(resolveApiUrl({ ...base, platform: "web", webHostname: "127.0.0.1" })).toBe(
      "http://127.0.0.1:4000",
    );
  });
  it("never crashes on a non-string explicit value (unset env or JSON-embedded config)", () => {
    for (const bad of [undefined, null, {}, 42, "", "  "]) {
      expect(() => resolveApiUrl({ ...base, explicit: bad, dev: false })).not.toThrow();
      expect(resolveApiUrl({ ...base, explicit: bad })).toBe("http://localhost:4000");
    }
  });
  it("unset in production: placeholder host is reported as unconfigured, a real one as production", () => {
    const prod = { ...base, dev: false };
    expect(resolveApiConfig({ ...prod, productionUrl: "https://api.adahaber.example" })).toEqual({
      url: "https://api.adahaber.example",
      source: "unconfigured",
    });
    expect(resolveApiConfig({ ...prod, productionUrl: "https://api.ada.cy/" })).toEqual({
      url: "https://api.ada.cy",
      source: "production",
    });
    expect(resolveApiConfig({ ...prod, productionUrl: "not a url" }).source).toBe("unconfigured");
  });
  it("unset on a deployed web export uses same-origin /api; locally it uses the dev API", () => {
    const web = { dev: false, platform: "web" as const, productionUrl: "https://api.adahaber.example" };
    expect(resolveApiConfig({ ...web, webHostname: "ada.cy", webOrigin: "https://ada.cy/" })).toEqual({
      url: "https://ada.cy/api",
      source: "web-same-origin",
    });
    expect(
      resolveApiConfig({ ...web, webHostname: "127.0.0.1", webOrigin: "http://127.0.0.1:5622" }),
    ).toEqual({
      url: "http://127.0.0.1:4000",
      source: "web-local",
    });
    expect(resolveApiConfig({ ...web }).source).toBe("web-local");
  });
  it("falls back to production outside development", () => {
    expect(resolveApiUrl({ ...base, dev: false, hostUri: "192.168.1.5:8081" })).toBe("https://api.example");
  });
});

describe("analytics batching", () => {
  it("sanitises props to the contract", () => {
    const p = sanitizeProps({
      a: "x".repeat(300),
      b: Number.NaN,
      c: true,
      [`k${"y".repeat(40)}`]: 1,
      d: null,
    });
    expect(p).toEqual({ a: "x".repeat(120), c: true });
  });
  it("rotates the id after 30 days or on garbage", () => {
    const now = Date.parse("2026-11-26T00:00:00Z");
    expect(shouldRotateId("2026-11-01T00:00:00Z", now)).toBe(false);
    expect(shouldRotateId("2026-10-20T00:00:00Z", now)).toBe(true);
    expect(shouldRotateId("nope", now)).toBe(true);
    expect(shouldRotateId(null, now)).toBe(true);
  });
  it("flushes at maxBatch and re-queues on failure", async () => {
    const sent: number[] = [];
    let fail = true;
    const b = createBatcher({
      maxBatch: 3,
      setTimer: () => 1,
      clearTimer: () => undefined,
      send: async (ev) => {
        if (fail) throw new Error("offline");
        sent.push(ev.length);
      },
    });
    for (let i = 0; i < 3; i++) b.track("feed_view", { i });
    await b.flush();
    expect(sent).toEqual([]);
    expect(b.size()).toBe(3);
    fail = false;
    b.track("app_open");
    await b.flush();
    expect(sent).toEqual([3, 1]);
    expect(b.size()).toBe(0);
  });
  it("respects opt-out and the queue cap", () => {
    const send = vi.fn(async () => undefined);
    let on = false;
    const b = createBatcher({
      send,
      maxQueue: 2,
      maxBatch: 50,
      enabled: () => on,
      setTimer: () => 1,
      clearTimer: () => undefined,
    });
    b.track("app_open");
    expect(b.size()).toBe(0);
    on = true;
    for (let i = 0; i < 5; i++) b.track("feed_view");
    expect(b.size()).toBe(2);
  });
});

describe("outbox", () => {
  const f: OutboxOp = { type: "follow", kind: "source", ref: "a" };
  it("cancels opposite ops and keeps the last of the same", () => {
    expect(enqueue(enqueue([], f), { type: "unfollow", kind: "source", ref: "a" })).toEqual([]);
    expect(enqueue(enqueue([], f), f)).toEqual([f]);
  });
  it("drains in order and stops at the first transient failure", async () => {
    const ops: OutboxOp[] = [
      f,
      { type: "bookmark", subject: "story", shortId: "abcd1234" },
      { type: "mute", kind: "topic", ref: "t" },
    ];
    let n = 0;
    const left = await drain(ops, async () => {
      if (++n === 2) throw new Error("net");
    });
    expect(left).toHaveLength(2);
    const dropped = await drain(
      ops,
      async () => {
        throw new Error("400");
      },
      () => true,
    );
    expect(dropped).toEqual([]);
  });
});

describe("format + locale helpers", () => {
  const now = Date.parse("2026-11-26T12:00:00Z");
  it("uses product phrasing in Turkish and Intl elsewhere", () => {
    expect(formatRelative(now - 5 * 60_000, "tr", "tr-TR", now)).toBe("5 dk");
    expect(formatRelative(now - 2 * 3600_000, "en", "en-GB", now)).toMatch(/2 hr|2 hours/);
  });
  it("detects stale snapshots", () => {
    expect(isStale(null, 1000)).toBe(true);
    expect(isStale(new Date(now - 500).toISOString(), 1000, now)).toBe(false);
    expect(isStale(new Date(now - 5000).toISOString(), 1000, now)).toBe(true);
  });
  it("adds alpha to hex", () => {
    expect(withAlpha("#0A5F78", 0.5)).toBe("#0A5F7880");
    expect(withAlpha("#fff", 1)).toBe("#ffffffff");
  });
  it("translator: all 8 locales are valid and fall back user -> en -> tr", () => {
    expect(LOCALES.map((l) => l.code)).toHaveLength(8);
    for (const l of LOCALES) {
      const t = createAppTranslator(l.code);
      expect(t("tab.akis")).not.toBe("tab.akis");
      expect(t("a.common.close")).not.toBe("a.common.close");
    }
    expect(
      createAppTranslator("tr")("a.story.cardLabel", { title: "T", source: "S", time: "1", count: 3 }),
    ).toContain("3");
    expect(createAppTranslator("de")("action.save")).toBe("Speichern"); // shared dictionary (machine-translated)
    // app-local keys are translated for de too (generated, machine-translated), with the same arguments
    expect(
      createAppTranslator("de")("a.story.cardLabel", { title: "T", source: "S", time: "1", count: 3 }),
    ).toBe("T. S, 1. 3 Quellen");
    // a key no locale file has still falls back user -> en -> tr
    expect(createAppTranslator("de", { en: { "x.only.en": "only en" } })("x.only.en" as never)).toBe(
      "only en",
    );
    // RTL: a fallback string is one isolated LTR run, an own translation is untouched
    expect(createAppTranslator("ar", { en: { "x.only.en": "15 sources" } })("x.only.en" as never)).toBe(
      "\u206615 sources\u2069",
    );
    expect(createAppTranslator("ar", { ar: { "x.own": "مصدر" } })("x.own" as never)).toBe("مصدر");
    expect(createAppTranslator("zz")("tab.akis")).toBe("Akış");
  });
});
