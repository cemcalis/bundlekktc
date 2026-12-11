import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(__dirname, "../apps/mobile/store");
const LIMITS = {
  title: 30,
  subtitle: 30,
  promotionalText: 170,
  shortDescription: 80,
  fullDescription: 4000,
  keywords: 100,
  whatsNew: 500,
} as const;

for (const lang of ["tr", "en"]) {
  describe(`store listing ${lang}`, () => {
    const l = JSON.parse(fs.readFileSync(path.join(dir, `listing.${lang}.json`), "utf8"));
    for (const [k, max] of Object.entries(LIMITS)) {
      it(`${k} <= ${max} characters`, () => {
        expect(typeof l[k]).toBe("string");
        expect([...l[k]].length).toBeLessThanOrEqual(max);
        expect(l[k].length).toBeGreaterThan(0);
      });
    }
    it("keywords are comma separated without spaces after commas and have no duplicates", () => {
      const parts = l.keywords.split(",");
      expect(parts.every((p: string) => p === p.trim() && p.length > 0)).toBe(true);
      expect(new Set(parts.map((p: string) => p.toLowerCase())).size).toBe(parts.length);
    });
    it("does not repeat the title in keywords (Apple counts title and subtitle already)", () => {
      expect(l.keywords.toLowerCase()).not.toContain("ada,");
    });
    it("uses https URLs only", () => {
      for (const k of ["supportUrl", "privacyUrl", "marketingUrl"]) expect(l[k]).toMatch(/^https:\/\//);
    });
  });
}
