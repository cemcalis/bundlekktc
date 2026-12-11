import { describe, expect, it } from "vitest";
import { mapSitePath, routeForPayload } from "../src/features/push/route";
import { countdownParts, daysUntil, mapsUrl, telUrl, weatherIcon } from "../src/features/rehber/helpers";

describe("push routing", () => {
  it("maps site paths and custom scheme links to app routes", () => {
    expect(mapSitePath("/haber/ornek-abc12345")).toBe("/story/ornek-abc12345");
    expect(mapSitePath("https://adahaber.example/tr/rehber/hava")).toBe(null);
    expect(mapSitePath("ada://story/ornek-abc12345")).toBe("/story/ornek-abc12345");
    expect(mapSitePath("/rehber/pharmacies")).toBe("/service/pharmacies");
    expect(mapSitePath("/ozet")).toBe("/digest");
    expect(mapSitePath("/gundem/baslik-abcd1234")).toBe("/article/baslik-abcd1234");
    expect(mapSitePath("/")).toBe("/");
    expect(mapSitePath("ada://haber-merkezi")).toBe("/haber-merkezi");
    expect(mapSitePath("ada://haber-merkezi?mode=breaking")).toBe("/haber-merkezi?mode=breaking");
    expect(mapSitePath("ada://haber-merkezi?mode=evil")).toBe("/haber-merkezi");
    expect(mapSitePath("ada://ara")).toBe("/(tabs)/ara");
    expect(mapSitePath("ada://kisa")).toBe("/(tabs)/kisa");
  });
  it("prefers url/path over shortId and ignores empty payloads", () => {
    expect(routeForPayload(undefined)).toBe(null);
    expect(routeForPayload({ shortId: "abc12345" })).toBe("/story/abc12345");
    expect(routeForPayload({ path: "/haber/x-abc12345", shortId: "zzz" })).toBe("/story/x-abc12345");
    expect(routeForPayload({ foo: 1 })).toBe(null);
  });
});

describe("rehber helpers", () => {
  it("counts calendar days", () => {
    const from = new Date(2026, 10, 26, 23, 30);
    expect(daysUntil("2026-11-26", from)).toBe(0);
    expect(daysUntil("2026-11-28", from)).toBe(2);
    expect(daysUntil("2026-11-20", from)).toBe(-6);
  });
  it("splits countdowns and never goes negative", () => {
    const now = Date.parse("2026-11-26T10:00:00Z");
    expect(countdownParts("2026-11-26T11:12:00Z", now)).toEqual({ h: 1, m: 12 });
    expect(countdownParts("2026-11-26T09:00:00Z", now)).toEqual({ h: 0, m: 0 });
  });
  it("builds tel and map urls", () => {
    expect(telUrl("+90 392 228-0000")).toBe("tel:+903922280000");
    expect(mapsUrl(35.1, 33.3, "x")).toContain("query=35.1,33.3");
    expect(mapsUrl(null, null, "Girne Eczane")).toContain("Girne%20Eczane");
  });
  it("falls back to a cloud icon", () => {
    expect(weatherIcon("rain")).toBe("CloudRain");
    expect(weatherIcon("???")).toBe("Cloud");
  });
});

import { pluralRule } from "../src/lib/intl-polyfill";

describe("plural polyfill", () => {
  it("matches CLDR for the supported locales", () => {
    expect(pluralRule("tr", 1)).toBe("one");
    expect(pluralRule("tr-TR", 2)).toBe("other");
    expect(pluralRule("ru", 21)).toBe("one");
    expect(pluralRule("ru", 3)).toBe("few");
    expect(pluralRule("ru", 11)).toBe("many");
    expect(pluralRule("ar", 0)).toBe("zero");
    expect(pluralRule("ar", 2)).toBe("two");
    expect(pluralRule("ar", 11)).toBe("many");
  });
});
