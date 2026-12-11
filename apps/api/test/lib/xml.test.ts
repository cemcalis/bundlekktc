import { describe, expect, it } from "vitest";
import {
  asArray,
  atomLink,
  parseFeedDate,
  parseXml,
  pick,
  textOf,
  truncateAfterRoot,
  zonedToUtcMs,
} from "../../src/lib/xml";

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

describe("xml parsing", () => {
  it("truncates trailing junk after the closing root tag and strips BOM", () => {
    const x =
      '﻿\n<?xml version="1.0"?><rss version="2.0"><channel><title>t</title></channel></rss>\n<!-- ad --><script>x</script>';
    expect(truncateAfterRoot(x).endsWith("</rss>")).toBe(true);
    expect(parseXml(x)).toHaveProperty("rss");
  });
  it("handles CDATA, entities, bare ampersands, illegal control chars", () => {
    const x = `<rss><channel><item><title><![CDATA[Şişli & <b>Co</b>]]></title><description>A &amp; B &#350;</description><link>http://a/?x=1&y=2</link>\u0001</item></channel></rss>`;
    const item = (parseXml(x) as { rss: { channel: { item: Record<string, unknown> } } }).rss.channel.item;
    expect(textOf(item.title)).toBe("Şişli & <b>Co</b>");
    expect(textOf(item.description)).toBe("A & B Ş");
    expect(textOf(item.link)).toBe("http://a/?x=1&y=2");
  });
  it("is namespace-prefix aware via pick and handles Atom links", () => {
    const x = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>T</title><link rel="self" href="http://s"/><link rel="alternate" href="http://alt"/><dc:date xmlns:dc="x">2026-01-01</dc:date></entry></feed>`;
    const e = (parseXml(x) as { feed: { entry: Record<string, unknown> } }).feed.entry;
    expect(atomLink(e.link)).toBe("http://alt");
    expect(textOf(pick(e, "published", "dc:date", "updated"))).toBe("2026-01-01");
    expect(asArray(undefined)).toEqual([]);
    expect(asArray(1)).toEqual([1]);
  });
  it("throws on empty input", () => {
    expect(() => parseXml("")).toThrow();
    expect(() => parseXml("   ")).toThrow();
  });
});

describe("parseFeedDate", () => {
  it("honors explicit offsets (RFC-822 and ISO)", () => {
    expect(iso(parseFeedDate("Thu, 26 Nov 2026 10:00:00 +0300"))).toBe("2026-11-26T07:00:00.000Z");
    expect(iso(parseFeedDate("Thu, 26 Nov 2026 10:00:00 GMT"))).toBe("2026-11-26T10:00:00.000Z");
    expect(iso(parseFeedDate("26 Nov 2026 10:00 EST"))).toBe("2026-11-26T15:00:00.000Z");
    expect(iso(parseFeedDate("2026-11-26T10:00:00+02:00"))).toBe("2026-11-26T08:00:00.000Z");
    expect(iso(parseFeedDate("2026-11-26T10:00:00.123Z"))).toBe("2026-11-26T10:00:00.123Z");
    expect(iso(parseFeedDate("2026-11-26T10:00:00-0500"))).toBe("2026-11-26T15:00:00.000Z");
  });
  it("defaults naive local times to the KKTC zone (DST aware)", () => {
    expect(iso(parseFeedDate("2026-11-26T10:00:00"))).toBe("2026-11-26T08:00:00.000Z");
    expect(iso(parseFeedDate("2026-07-01 10:00:00"))).toBe("2026-07-01T07:00:00.000Z");
    expect(iso(parseFeedDate("26 Nov 2026 10:00:00"))).toBe("2026-11-26T08:00:00.000Z");
    expect(iso(parseFeedDate("26.11.2026 10:30"))).toBe("2026-11-26T08:30:00.000Z");
    expect(iso(parseFeedDate("2026-11-26T10:00:00", { defaultZone: "UTC" }))).toBe(
      "2026-11-26T10:00:00.000Z",
    );
    expect(iso(parseFeedDate("2026-11-26"))).toBe("2026-11-25T22:00:00.000Z");
  });
  it("returns null for junk", () => {
    expect(parseFeedDate("")).toBeNull();
    expect(parseFeedDate("yesterday-ish")).toBeNull();
    expect(parseFeedDate(undefined)).toBeNull();
  });
  it("zonedToUtcMs works across the DST switch", () => {
    // Cyprus DST starts last Sunday of March 2026 (29th) at 03:00 -> 04:00
    expect(new Date(zonedToUtcMs(2026, 2, 29, 12, 0, 0, 0, "Europe/Nicosia")).toISOString()).toBe(
      "2026-03-29T09:00:00.000Z",
    );
    expect(new Date(zonedToUtcMs(2026, 2, 28, 12, 0, 0, 0, "Europe/Nicosia")).toISOString()).toBe(
      "2026-03-28T10:00:00.000Z",
    );
  });
});
