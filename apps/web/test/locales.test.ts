import { describe, expect, it } from "vitest";
import {
  buildAlternates,
  COMPLETE_LOCALES,
  dirOf,
  filterAcceptLanguage,
  isLocaleCode,
  localizedPath,
  negotiateLocale,
  stripLocale,
} from "@/i18n/locales";

describe("locales", () => {
  it("knows all 8 codes and only tr/en as complete", () => {
    for (const c of ["tr", "en", "de", "ru", "ar", "fa", "el", "fr"]) expect(isLocaleCode(c)).toBe(true);
    expect(isLocaleCode("xx")).toBe(false);
    expect(COMPLETE_LOCALES).toEqual(["tr", "en"]);
  });
  it("derives dir", () => {
    expect(dirOf("ar")).toBe("rtl");
    expect(dirOf("fa")).toBe("rtl");
    expect(dirOf("tr")).toBe("ltr");
    expect(dirOf("nope")).toBe("ltr");
  });
  it("prefixes every locale except tr", () => {
    expect(localizedPath("/gundem", "tr")).toBe("/gundem");
    expect(localizedPath("/gundem", "en")).toBe("/en/gundem");
    expect(localizedPath("/", "en")).toBe("/en");
    expect(localizedPath("/", "tr")).toBe("/");
    expect(localizedPath("x", "ar")).toBe("/ar/x");
  });
  it("strips a locale prefix", () => {
    expect(stripLocale("/en/gundem")).toBe("/gundem");
    expect(stripLocale("/en")).toBe("/");
    expect(stripLocale("/gundem")).toBe("/gundem");
    expect(stripLocale("/ek/ab")).toBe("/ek/ab");
  });
});

describe("negotiation", () => {
  it("selects complete locales only", () => {
    expect(negotiateLocale("en-US,en;q=0.9")).toBe("en");
    expect(negotiateLocale("tr-TR,tr;q=0.9,en;q=0.8")).toBe("tr");
    expect(negotiateLocale("ar-SA,ar;q=0.9")).toBe("tr");
    expect(negotiateLocale("de-DE,de;q=0.9,en;q=0.7")).toBe("en");
    expect(negotiateLocale("fr;q=0.9, en;q=0.1")).toBe("en");
    expect(negotiateLocale(null)).toBe("tr");
    expect(negotiateLocale("*")).toBe("tr");
  });
  it("honours q ordering and q=0", () => {
    expect(negotiateLocale("en;q=0.3,tr;q=0.8")).toBe("tr");
    expect(negotiateLocale("en;q=0,tr;q=0.1")).toBe("tr");
  });
  it("filters Accept-Language for the router", () => {
    expect(filterAcceptLanguage("ar-SA,ar;q=0.9,en;q=0.5")).toBe("en;q=0.5");
    expect(filterAcceptLanguage("ar,fa")).toBeUndefined();
    expect(filterAcceptLanguage(null)).toBeUndefined();
    expect(filterAcceptLanguage("tr-TR,tr;q=0.9")).toBe("tr-TR, tr;q=0.9");
  });
});

describe("hreflang", () => {
  const base = "https://x.example";
  it("advertises complete locales + x-default only", () => {
    const a = buildAlternates({ path: "/gundem", locale: "tr", baseUrl: base });
    expect(a.languages).toEqual({
      tr: "https://x.example/gundem",
      en: "https://x.example/en/gundem",
      "x-default": "https://x.example/gundem",
    });
    expect(a.canonical).toBe("https://x.example/gundem");
  });
  it("home path and trailing slash", () => {
    const a = buildAlternates({ path: "/", locale: "en", baseUrl: `${base}/` });
    expect(a.languages.tr).toBe("https://x.example/");
    expect(a.languages.en).toBe("https://x.example/en");
    expect(a.canonical).toBe("https://x.example/en");
  });
  it("restricts to available translations; incomplete locales never appear", () => {
    const a = buildAlternates({ path: "/h", locale: "tr", baseUrl: base, available: ["tr", "ar"] });
    expect(Object.keys(a.languages).sort()).toEqual(["tr", "x-default"]);
    const b = buildAlternates({ path: "/h", locale: "ar", baseUrl: base });
    expect(b.languages.ar).toBeUndefined();
    expect(b.canonical).toBe("https://x.example/h");
  });
});
