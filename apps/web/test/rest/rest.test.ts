import { describe, expect, it } from "vitest";
import { legalDoc } from "@/features/legal/docs";
import { districtLabel, longDate, nf, todayIso } from "@/features/rehber/format";
import { GUIDE_PATHS } from "@/features/rehber/paths";
import { getAnalyticsId, isOptedOut, rotateAnalyticsId, setOptOut } from "@/lib/analytics";
import { qrSvgFor } from "@/lib/qr";

describe("analytics id", () => {
  it("is stable within 30 days and rotates after", () => {
    const t0 = 1_800_000_000_000;
    const a = rotateAnalyticsId(t0);
    expect(a).toHaveLength(32);
    expect(getAnalyticsId(t0 + 86_400_000)).toBe(a);
    expect(getAnalyticsId(t0 + 31 * 86_400_000)).not.toBe(a);
  });
  it("honours opt-out", () => {
    setOptOut(true);
    expect(isOptedOut()).toBe(true);
    setOptOut(false);
    expect(isOptedOut()).toBe(false);
  });
});

describe("rehber helpers", () => {
  it("formats the daily sentence date per locale", () => {
    expect(longDate("2026-11-27", "tr")).toBe("27 Kasım 2026 Cuma");
    expect(longDate("2026-11-27", "en")).toContain("27 November 2026");
  });
  it("number format and district labels", () => {
    expect(nf(1234.5, "tr")).toBe("1.234,50");
    expect(districtLabel("gazimagusa", "tr")).toBe("Gazimağusa");
    expect(districtLabel("gazimagusa", "en")).toBe("Famagusta");
    expect(todayIso(Date.UTC(2026, 10, 27, 22, 30))).toBe("2026-11-28"); // 22:30Z is already the 28th in KKTC
  });
  it("sitemap paths are unique and absolute", () => {
    expect(new Set(GUIDE_PATHS).size).toBe(GUIDE_PATHS.length);
    expect(GUIDE_PATHS.every((p) => p.startsWith("/"))).toBe(true);
    expect(GUIDE_PATHS).toContain("/rehber/nobetci-eczane/girne");
  });
});

describe("legal documents", () => {
  it("keeps placeholders visible and flags drafts", () => {
    const { doc } = legalDoc("gizlilik", "tr");
    expect(doc.draft).toBe(true);
    expect(doc.html).toContain('class="ada-placeholder"');
    expect(doc.html).not.toContain("<h1>");
  });
  it("uses English where it exists and flags the Turkish fallback otherwise", () => {
    expect(legalDoc("gizlilik", "en").fallback).toBe(false);
    expect(legalDoc("kunye", "en").fallback).toBe(true);
  });
});

describe("qr", () => {
  it("renders an svg with currentColor modules", () => {
    const svg = qrSvgFor("https://example.com/app");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('fill="currentColor"');
  });
});
