import { describe, expect, it } from "vitest";
import {
  createTranslator,
  dictionaries,
  fallbackChain,
  formatMessage,
  localeMeta,
  resolveLocale,
} from "../src";

describe("i18n", () => {
  it("tr and en dictionaries have identical keys", () => {
    expect(Object.keys(dictionaries.en ?? {}).sort()).toEqual(Object.keys(dictionaries.tr ?? {}).sort());
  });
  it("every registered locale has exactly the tr keys and the same placeholders", () => {
    const keys = Object.keys(dictionaries.tr ?? {}).sort();
    const vars = (s: string) => [...s.matchAll(/\{(\w+)(?=[,}])/g)].map((m) => m[1]).sort();
    for (const code of ["en", "de", "ru", "ar", "fa", "el", "fr"]) {
      const d = dictionaries[code] as Record<string, string>;
      expect(Object.keys(d).sort(), code).toEqual(keys);
      for (const k of keys) {
        const src = (dictionaries.tr as Record<string, string>)[k] as string;
        expect(vars(d[k] as string), `${code}:${k}`).toEqual(vars(src));
        expect((d[k] as string).trim().length, `${code}:${k}`).toBeGreaterThan(0);
      }
    }
  });
  it("new locales use their own script, RTL ones are flagged rtl and plural categories resolve", () => {
    const d = dictionaries as Record<string, Record<string, string>>;
    expect(d.ar?.["action.share"]).toMatch(/[\u0600-\u06FF]/);
    expect(d.fa?.["action.share"]).toMatch(/[\u0600-\u06FF]/);
    expect(d.ru?.["action.share"]).toMatch(/[\u0400-\u04FF]/);
    expect(d.el?.["action.share"]).toMatch(/[\u0370-\u03FF]/);
    expect(localeMeta("ar").dir).toBe("rtl");
    expect(localeMeta("fa").dir).toBe("rtl");
    const ru = createTranslator("ru");
    expect(ru("story.sourceCount", { count: 1 })).toBe("1 источник");
    expect(ru("story.sourceCount", { count: 3 })).toBe("3 источника");
    expect(ru("story.sourceCount", { count: 5 })).toBe("5 источников");
    const ar = createTranslator("ar");
    expect(ar("story.sourceCount", { count: 2 })).toBe("مصدران");
    expect(ar("story.sourceCount", { count: 7 })).toBe("7 مصادر");
    expect(ar("brand.about")).toContain("Ada");
  });
  it("plural and variable formatting", () => {
    expect(formatMessage("{count, plural, one {# source} other {# sources}}", { count: 1 }, "en")).toBe(
      "1 source",
    );
    expect(formatMessage("{count, plural, one {# source} other {# sources}}", { count: 3 }, "en")).toBe(
      "3 sources",
    );
    expect(formatMessage("{n, plural, =0 {none} one {# x} other {# xs}}", { n: 0 }, "en")).toBe("none");
    expect(formatMessage("{g, select, f {she} other {they}}", { g: "f" })).toBe("she");
    expect(formatMessage("Merhaba {name}, {missing}", { name: "Ada" })).toBe("Merhaba Ada, {missing}");
  });
  it("isolates interpolated text in RTL locales only", () => {
    expect(formatMessage("مرحبا {name}", { name: "Lefkoşa" }, "ar-u-nu-latn")).toBe("مرحبا \u2068Lefkoşa\u2069");
    expect(formatMessage("سلام {name}", { name: "Ada" }, "fa-IR")).toBe("سلام \u2068Ada\u2069");
    expect(formatMessage("Hallo {name}", { name: "Ada" }, "de-DE")).toBe("Hallo Ada");
  });
  it("translator injects the brand and falls back user -> en -> tr", () => {
    const t = createTranslator("tr");
    expect(t("brand.about")).toContain("KKTC");
    expect(t("story.sourceCount", { count: 4 })).toBe("4 kaynak");
    const en = createTranslator("en");
    expect(en("action.share")).toBe("Share");
    const de = createTranslator("de");
    expect(de("action.share")).toBe("Teilen");
    expect(createTranslator("xx")("action.share")).toBe("Paylaş"); // unknown locale -> tr
    expect(createTranslator("de", { tr: { "action.share": "Paylaş" } })("action.share")).toBe("Paylaş");
    expect(fallbackChain("de")).toEqual(["de", "en", "tr"]);
  });
  it("resolves locales from Accept-Language and knows RTL", () => {
    expect(resolveLocale("en-US,en;q=0.9,tr;q=0.8")).toBe("en");
    expect(resolveLocale("tr-CY")).toBe("tr");
    expect(resolveLocale("ar-EG;q=0.5,xx;q=0.9")).toBe("ar");
    expect(resolveLocale("zh")).toBe("tr");
    expect(resolveLocale(null)).toBe("tr");
    expect(localeMeta("ar").dir).toBe("rtl");
    expect(localeMeta("fa").dir).toBe("rtl");
    expect(createTranslator("ar").dir).toBe("rtl");
  });
});
