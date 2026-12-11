import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * No Turkish literals in components: UI text lives in dictionaries (shared dictionaries, web messages/*.json,
 * mobile strings). Files below are dictionary modules themselves, admin tooling (tr/en by design, not in the
 * language picker), dev-only pages, or logic that must contain Turkish letters (stop words, key maps).
 */
const root = resolve(__dirname, "../../..");
const ALLOW = [
  /\/features\/admin\//, /\/lib\/admin\//, /\/app\/admin\//, /%5Fstyleguide\//, /\/features\/legal\//,
  // web dictionary modules (tr/en pairs, other locales via .tmp-free generated overlays in messages/copy)
  /features\/catalog\/copy\.ts$/, /features\/games\/i18n\.ts$/, /features\/growth\/messages\.ts$/,
  /features\/home\/copy\.ts$/, /features\/kisa\/messages\.ts$/, /features\/settings\/easy-copy\.ts$/,
  // logic that needs Turkish letters
  /features\/games\/keys\.ts$/, /lib\/seo\/text\.ts$/, /app\/manifest\.ts$/, /app\/offline\.html\//,
  // mobile dictionary modules
  /features\/strings\//, /\/strings(-data)?\.ts$/, /features\/growth\/entries\.ts$/,
  /features\/settings\/senior-strings\.ts$/, /features\/games\/i18n\.ts$/, /i18n\/app-tr\.ts$/,
  /features\/games\/KelimeScreen\.tsx$/, /i18n\/locales\//, // generated locale dictionaries
];
const TR_CHARS = /[çğıöşüÇĞİÖŞÜ]/;
const TR_WORDS = /["'`>](Haber|Haberler|Kaydet|Ayarlar|Geri|Tamam|Paylaş|Kapat|İptal|Devam|Giriş|Tümü|Yükle|Ara)["'`<]/;

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) f !== "node_modules" && walk(p, out);
    else if (/\.(ts|tsx)$/.test(f) && !/\.(test|spec)\./.test(f)) out.push(p);
  }
  return out;
}

function literalLines(src: string): string[] {
  const hits: string[] = [];
  let block = false;
  for (const [i, line] of src.split("\n").entries()) {
    let s = line;
    if (block) {
      if (!s.includes("*/")) continue;
      s = s.slice(s.indexOf("*/") + 2);
      block = false;
    }
    s = s.replace(/\/\*.*?\*\//g, "");
    if (s.includes("/*")) {
      s = s.slice(0, s.indexOf("/*"));
      block = true;
    }
    s = s.replace(/\/\/.*$/, "");
    const quoted = /(["'`>])[^"'`<>]*[çğıöşüÇĞİÖŞÜ]|[çğıöşüÇĞİÖŞÜ][^"'`<>]*(["'`<])/.test(s) && TR_CHARS.test(s);
    if (quoted || TR_WORDS.test(s)) hits.push(`${i + 1}: ${s.trim().slice(0, 80)}`);
  }
  return hits;
}

describe("no Turkish literals outside dictionaries", () => {
  for (const app of ["apps/web/src", "apps/mobile/src", "apps/mobile/app"]) {
    it(app, () => {
      let files: string[] = [];
      try {
        files = walk(join(root, app));
      } catch {
        return;
      }
      expect(files.length, "scanner found no files").toBeGreaterThan(20);
      const bad: string[] = [];
      for (const f of files) {
        const rel = relative(root, f);
        if (ALLOW.some((r) => r.test(`/${rel}`))) continue;
        const hits = literalLines(readFileSync(f, "utf8"));
        if (hits.length) bad.push(`${rel}\n  ${hits.slice(0, 3).join("\n  ")}`);
      }
      expect(bad, `move these strings into the dictionaries:\n${bad.join("\n")}`).toEqual([]);
    });
  }
});
