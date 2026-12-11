import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { growthMessages } from "../src/features/growth/messages";
import { parityMessages } from "../src/features/kisa/messages";

/** tr is the source. en must match it exactly; every other locale may only miss keys (falls back to en) and must keep ICU arguments. */
type Tree = { [k: string]: string | Tree };
const dir = join(__dirname, "../src/messages");
const load = (c: string): Tree => JSON.parse(readFileSync(join(dir, `${c}.json`), "utf8"));
const flat = (o: Tree, p = "", acc: Record<string, string> = {}) => {
  for (const [k, v] of Object.entries(o)) {
    if (typeof v === "string") acc[p + k] = v;
    else flat(v, `${p}${k}.`, acc);
  }
  return acc;
};
const merged = (c: string) => ({
  ...flat(existsSync(join(dir, `${c}.json`)) ? load(c) : {}),
  ...flat((parityMessages[c] ?? {}) as unknown as Tree),
  ...flat((growthMessages[c] ?? {}) as unknown as Tree),
});
/** Sorted ICU argument names, descending into plural/select branches (a branch body like "{today}" is text, not an argument). */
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

const tr = merged("tr");
const en = merged("en");

describe("web messages", () => {
  it("tr and en have identical keys and ICU arguments", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(tr).sort());
    for (const k of Object.keys(tr)) expect(args(en[k] as string), k).toEqual(args(tr[k] as string));
  });

  for (const code of ["de", "fr", "ru", "el", "ar", "fa"]) {
    it(`${code}: no extra keys, same ICU arguments, own script, no Turkish leaks, >= coverage floor`, () => {
      const m = merged(code);
      const keys = Object.keys(m);
      expect(keys.filter((k) => !(k in en))).toEqual([]);
      const bad: string[] = [];
      for (const [k, v] of Object.entries(m)) {
        if (!v.trim()) bad.push(`${k}: empty`);
        else if (args(v) !== args(en[k] as string))
          bad.push(`${k}: arguments ${args(v)} vs ${args(en[k] as string)}`);
        else if (TR_LEAK.test(v.replace(KEEP, "")) && !TR_LEAK.test((en[k] as string).replace(KEEP, "")))
          bad.push(`${k}: Turkish text in ${code}`);
        else if (
          v !== en[k] &&
          SCRIPT[code] &&
          /[A-Za-z]{4,}/.test((en[k] as string).replace(/\{[^}]*\}/g, "")) &&
          !SCRIPT[code]?.test(v)
        )
          bad.push(`${k}: not in the ${code} script`);
      }
      expect(bad.slice(0, 10), `${bad.length} problems`).toEqual([]);
      expect(keys.length / Object.keys(en).length).toBeGreaterThanOrEqual(COVERAGE_MIN[code] ?? 0.95);
    });
  }
});
