import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs tool module
import { ORDER, OVERRIDES } from "../src/i18n/tools/overrides.mjs";

function names(s: string, out: string[] = []): string[] {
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
    if (comma >= 0) for (const m of body.matchAll(/(?:=\d+|\w+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)) names(m[1] as string, out);
    i = j;
  }
  return out;
}
const args = (s: string) => [...new Set(names(s))].sort().join("|");
const SCRIPT: Record<string, RegExp> = { ru: /[Ѐ-ӿ]/, el: /[Ͱ-Ͽ]/, ar: /[؀-ۿ]/, fa: /[؀-ۿ]/ };

describe("hand-written overrides", () => {
  it("keep every placeholder, use their own script and are never Turkish", () => {
    for (const [en, list] of Object.entries(OVERRIDES) as [string, string[]][]) {
      expect(list.length, en).toBe(ORDER.length);
      list.forEach((t, i) => {
        const code = ORDER[i] as string;
        const cleaned = t.replace(/Lefkoşa|Türkiye/g, "");
        expect(args(t), `${code}: ${en}`).toBe(args(en));
        expect(/[ığşİ]/.test(cleaned), `${code} Turkish: ${en}`).toBe(false);
        if (SCRIPT[code] && /[A-Za-z]{3,}/.test(en.replace(/\{[^}]*\}|Ada|WhatsApp|Safari|Home Screen/g, "")))
          expect(SCRIPT[code]?.test(t), `${code} script: ${en}`).toBe(true);
      });
    }
  });
  it("plural overrides define every CLDR category of their language ", () => {
    for (const [en, list] of Object.entries(OVERRIDES) as [string, string[]][]) {
      if (!en.includes(", plural,")) continue;
      list.forEach((t, i) => {
        const code = ORDER[i] as string;
        const need = new Intl.PluralRules(code).resolvedOptions().pluralCategories.filter((c) => !(code === "fr" && c === "many"));
        for (const c of en.includes("=0 {today}") ? need.filter((x) => x !== "one" && x !== "zero" && x !== "two") : need) expect(new RegExp(`(^|[ {])${c} \\{`).test(t), `${code} ${c}: ${en}`).toBe(true);
      });
    }
  });
});
