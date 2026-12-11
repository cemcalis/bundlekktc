import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  articlePath,
  CATEGORIES,
  CATEGORY_SLUGS,
  DISTRICTS,
  KKTC_TIME_ZONE,
  kktcLocalToUtcIso,
  kktcUtcOffsetMinutes,
  parseSlugId,
  RESERVED_TOP_LEVEL_WORDS,
  slugifyTr,
  storyPath,
  TOPIC_SEEDS,
} from "../src";

describe("KKTC time zone", () => {
  it("is Europe/Nicosia with EET (+2) in winter and EEST (+3) in summer", () => {
    expect(KKTC_TIME_ZONE).toBe("Europe/Nicosia");
    expect(kktcUtcOffsetMinutes("2026-01-15T12:00:00Z")).toBe(120);
    expect(kktcUtcOffsetMinutes("2026-07-15T12:00:00Z")).toBe(180);
    expect(kktcUtcOffsetMinutes("2026-03-29T00:59:00Z")).toBe(120);
    expect(kktcUtcOffsetMinutes("2026-03-29T01:00:00Z")).toBe(180);
    expect(kktcUtcOffsetMinutes("2026-10-25T00:59:00Z")).toBe(180);
    expect(kktcUtcOffsetMinutes("2026-10-25T01:00:00Z")).toBe(120);
  });
  it("is not the Istanbul fixed +3 zone", () => {
    const off = (tz: string, d: string) =>
      new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "longOffset" })
        .format(new Date(d))
        .split(", ")[1];
    expect(off("Europe/Istanbul", "2026-01-15T12:00:00Z")).toBe("GMT+03:00");
    expect(off(KKTC_TIME_ZONE, "2026-01-15T12:00:00Z")).toBe("GMT+02:00");
    expect(off("Asia/Famagusta", "2026-01-15T12:00:00Z")).toBe(off(KKTC_TIME_ZONE, "2026-01-15T12:00:00Z"));
  });
  it("converts zone-less local KKTC times (TAK html adapter) to UTC", () => {
    expect(kktcLocalToUtcIso(2026, 11, 26, 13, 18, 48)).toBe("2026-11-26T11:18:48.000Z");
    expect(kktcLocalToUtcIso(2026, 7, 1, 13, 0, 0)).toBe("2026-07-01T10:00:00.000Z");
  });
});

describe("taxonomy constants", () => {
  it("has the 8 categories with unique slugs, labels and token color keys", () => {
    expect(CATEGORIES.map((c) => c.slug)).toEqual([...CATEGORY_SLUGS]);
    expect(CATEGORIES).toHaveLength(8);
    expect(new Set(CATEGORIES.map((c) => c.colorKey)).size).toBe(8);
    for (const c of CATEGORIES) expect(c.colorKey).not.toMatch(/#/);
  });
  it("category slugs never collide with reserved top-level words", () => {
    for (const c of CATEGORY_SLUGS) expect(RESERVED_TOP_LEVEL_WORDS as readonly string[]).not.toContain(c);
  });
  it("districts match apps/api/data/services/districts.json", () => {
    const json = JSON.parse(
      readFileSync(new URL("../../../apps/api/data/services/districts.json", import.meta.url), "utf8"),
    ) as {
      districts: { id: string; kind: string; name_tr: string; name_en: string; lat: number; lon: number }[];
    };
    expect(
      DISTRICTS.map((d) => ({ id: d.id, kind: d.kind, tr: d.tr, en: d.en, lat: d.lat, lon: d.lon })),
    ).toEqual(
      json.districts.map((d) => ({
        id: d.id,
        kind: d.kind,
        tr: d.name_tr,
        en: d.name_en,
        lat: d.lat,
        lon: d.lon,
      })),
    );
  });
  it("topic seeds are unique and place topics point at real districts", () => {
    expect(new Set(TOPIC_SEEDS.map((t) => t.slug)).size).toBe(TOPIC_SEEDS.length);
    const ids = new Set(DISTRICTS.map((d) => d.id));
    for (const t of TOPIC_SEEDS.filter((x) => x.kind === "place"))
      expect(ids.has(t.districtId ?? "")).toBe(true);
  });
});

describe("route helpers", () => {
  it("builds and parses article/story paths", () => {
    expect(articlePath("gundem", "girne-yol", "a1b2c3d4")).toBe("/gundem/girne-yol-a1b2c3d4");
    expect(storyPath("girne-yol", "k3f9a2xq")).toBe("/haber/girne-yol-k3f9a2xq");
    expect(parseSlugId("girne-yol-a1b2c3d4")).toEqual({ slug: "girne-yol", shortId: "a1b2c3d4" });
    expect(parseSlugId("a1b2c3d4")).toEqual({ slug: "", shortId: "a1b2c3d4" });
    expect(parseSlugId("Girne_Yol")).toBeNull();
  });
  it("slugifyTr output is valid for the slug segment (ı->i, ASCII)", () => {
    const slug = slugifyTr("Kıbrıs’ta Kasım ayı: Şiddetli yağış!");
    expect(slug).toBe("kibrista-kasim-ayi-siddetli-yagis");
    expect(parseSlugId(`${slug}-a1b2c3d4`)?.slug).toBe(slug);
  });
});
