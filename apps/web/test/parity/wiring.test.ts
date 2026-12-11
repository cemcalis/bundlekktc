import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE_PATHS } from "@/features/rehber/paths";
import { LEGAL_LINKS, ME_LINKS } from "@/lib/shell-config";
import en from "@/messages/en.json";
import tr from "@/messages/tr.json";

const pagesDir = join(__dirname, "../../src/app/[locale]");
const hasPage = (href: string) => existsSync(join(pagesDir, ...href.split("/").filter(Boolean), "page.tsx"));

describe("navigation wiring (parity-closer)", () => {
  it("every footer link points at a real page", () => {
    for (const l of [...LEGAL_LINKS, ...ME_LINKS]) expect(hasPage(l.href), l.href).toBe(true);
  });

  it("the new feature pages are reachable from the footer", () => {
    const hrefs = [...LEGAL_LINKS, ...ME_LINKS].map((l) => l.href);
    for (const h of [
      "/icerik-magazasi",
      "/benim-adam",
      "/ilgi-alanlari",
      "/oyunlar",
      "/kisa",
      "/okuyucu",
      "/ozet",
      "/hakkimizda",
      "/iletisim",
      "/reklam",
    ])
      expect(hrefs, h).toContain(h);
  });

  it("indexable product and company pages are in pages.xml", () => {
    for (const p of ["/icerik-magazasi", "/oyunlar", "/kisa", "/ozet", "/hakkimizda", "/iletisim", "/reklam"])
      expect(GUIDE_PATHS, p).toContain(p);
    // personal / noindex pages must not be offered to crawlers
    for (const p of ["/benim-adam", "/ilgi-alanlari", "/okuyucu", "/arama", "/yazar"])
      expect(
        GUIDE_PATHS.some((x) => x.startsWith(p)),
        p,
      ).toBe(false);
  });

  it("every sitemap path has a page", () => {
    for (const p of GUIDE_PATHS.filter((x) => !/\/(girne|gazimagusa|guzelyurt|iskele|lefke)$/.test(x)))
      expect(hasPage(p), p).toBe(true);
  });

  it("tr and en carry the same Company and Engage keys", () => {
    const keys = (o: unknown, p = ""): string[] =>
      typeof o === "object" && o ? Object.entries(o).flatMap(([k, v]) => keys(v, `${p}.${k}`)) : [p];
    for (const ns of ["Company", "Engage"] as const) expect(keys(tr[ns]).sort()).toEqual(keys(en[ns]).sort());
    expect(readdirSync(pagesDir)).toContain("yazar");
  });
});
