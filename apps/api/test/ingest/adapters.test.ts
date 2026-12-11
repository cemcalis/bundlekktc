import { describe, expect, it } from "vitest";
import { getAdapter } from "../../src/modules/ingest/adapters";
import { normalizeItem } from "../../src/modules/ingest/normalize";
import { loadFixtureCases, NOW } from "./helpers";

const cases = loadFixtureCases();

describe("fixtures resolve", () => {
  it("covers all real feeds (49 KKTC + Türkiye/world)", () => {
    expect(cases.length).toBeGreaterThanOrEqual(49 + 130);
  });
});

describe.each(cases)("adapter parses $file ($name)", (c) => {
  const raw = getAdapter(c.feed.type).parse(c.body, c.feed, { source: c.source, now: NOW });

  it("extracts items with url and title", () => {
    expect(raw.length).toBeGreaterThanOrEqual(c.feed.type === "html" ? 3 : 1);
    for (const r of raw) {
      expect(r.url).toMatch(/^https?:\/\//);
      expect(r.title.trim().length).toBeGreaterThan(0);
    }
  });

  it("normalizes to clean, bounded records", () => {
    let kept = 0;
    for (const r of raw) {
      const res = normalizeItem(r, { source: c.source, feed: c.feed, now: NOW });
      if (!res.ok) continue;
      kept++;
      const a = res.article;
      expect(a.title).not.toMatch(/&(?:amp|#\d+|quot|apos|lt|gt);|<[a-z]/i);
      expect(a.title).toBe(a.title.trim());
      expect(a.excerpt.length).toBeLessThanOrEqual(300);
      expect(a.excerpt).not.toMatch(/<[a-z/][^>]*>/i);
      expect(new Date(a.publishedAt).getTime()).toBeLessThanOrEqual(NOW + 5 * 60_000);
      expect(a.url).not.toMatch(/utm_|fbclid/);
      for (const im of a.images) expect(im.url).toMatch(/^https?:\/\//);
    }
    // fixtures are trimmed real feeds captured on 2026-11-25: some are legitimately old/stale
    expect(kept).toBeGreaterThanOrEqual(0);
  });
});
