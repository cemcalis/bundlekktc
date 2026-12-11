import { describe, expect, it, vi } from "vitest";
import "./_dev-flag";

// feature string modules register into the translator through "@/i18n" (which pulls expo-localization): keep only the translator.
vi.mock("@/i18n", async () => {
  const t = await import("../src/i18n/translator");
  return { registerDictionary: t.registerDictionary, useI18n: () => ({}) };
});

import "../src/features/strings";
import "../src/features/settings/senior-strings";
import "../src/features/catalog/strings";
import "../src/features/feed/strings";
import "../src/features/growth/strings";
import "../src/features/briefing/strings";
import { rawDictionary } from "../src/i18n/translator";

function argNames(s: string, out: string[] = []): string[] {
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== "{") continue;
    let depth = 0;
    let j = i;
    for (; j < s.length; j++) {
      if (s[j] === "{") depth++;
      else if (s[j] === "}" && --depth === 0) break;
    }
    const body = s.slice(i + 1, j);
    const comma = body.indexOf(",");
    out.push((comma < 0 ? body : body.slice(0, comma)).trim());
    if (comma >= 0)
      for (const m of body.matchAll(/(?:=\d+|\w+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g))
        argNames(m[1] as string, out);
    i = j;
  }
  return out;
}
const args = (s: string) =>
  [...new Set(argNames(s))]
    .filter((a) => a !== "brand")
    .sort()
    .join("|");
const TR_LEAK = /[ığşİĞŞ]/;
const KEEP =
  /Lefkoşa|Güzelyurt|İskele|Gazimağusa|Girne|Lefke|Kıbrıs|Kıb-Tek|Taşucu|Günün Özeti|Kolay mod|Türkçe|Türkiye|İlk/g;
const SCRIPT: Record<string, RegExp> = { ru: /[Ѐ-ӿ]/, el: /[Ͱ-Ͽ]/, ar: /[؀-ۿ]/, fa: /[؀-ۿ]/ };
// Minimum share of keys translated. ru/el/ar/fa stay at 0 until the qwen3 run finishes (docs/progress/languages.md); raise to 0.95 then.
const COVERAGE_MIN: Record<string, number> = { de: 0.95, fr: 0.95, ru: 0, el: 0, ar: 0, fa: 0 };
const tr = rawDictionary("tr");
const en = rawDictionary("en");

describe("mobile strings", () => {
  it("tr and en have identical keys and ICU arguments", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(tr).sort());
    for (const k of Object.keys(tr)) expect(args(en[k] as string), k).toEqual(args(tr[k] as string));
  });
  for (const code of ["de", "fr", "ru", "el", "ar", "fa"]) {
    it(`${code}: no extra keys, same ICU arguments, own script, no Turkish leaks, >= coverage floor`, () => {
      const m = rawDictionary(code);
      const bad: string[] = [];
      for (const [k, v] of Object.entries(m)) {
        const e = en[k];
        if (e === undefined) bad.push(`${k}: extra key`);
        else if (!(v ?? "").trim()) bad.push(`${k}: empty`);
        else if (args(v as string) !== args(e)) bad.push(`${k}: arguments differ`);
        else if (TR_LEAK.test((v as string).replace(KEEP, "")) && !TR_LEAK.test(e.replace(KEEP, "")))
          bad.push(`${k}: Turkish text in ${code}`);
        else if (
          v !== e &&
          SCRIPT[code] &&
          /[A-Za-z]{4,}/.test(e.replace(/\{[^}]*\}/g, "")) &&
          !SCRIPT[code]?.test(v as string)
        )
          bad.push(`${k}: not in the ${code} script`);
      }
      expect(bad.slice(0, 10), `${bad.length} problems`).toEqual([]);
      // shared dictionary keys are complete; app keys may fall back to en for the few strings the model could not do
      const own = Object.keys(m).filter((k) => k in en).length;
      expect(own / Object.keys(en).length).toBeGreaterThanOrEqual(COVERAGE_MIN[code] ?? 0.95);
    });
  }
});
