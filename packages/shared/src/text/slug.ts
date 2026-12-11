import { foldTr } from "./fold";

/**
 * ASCII-only URL slug from Turkish (or mixed) text. Max `max` chars (default 80),
 * cut on a word boundary; no leading/trailing hyphen.
 */
export function slugifyTr(s: string, max = 80): string {
  const base = foldTr(s.replace(/[‘’ʼ'`´]/g, ""))
    .replace(/&/g, " ve ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (base.length <= max) return base;
  const cut = base.slice(0, max + 1);
  const lastHyphen = cut.lastIndexOf("-");
  const out = lastHyphen > 0 ? cut.slice(0, lastHyphen) : base.slice(0, max);
  return out.replace(/^-+|-+$/g, "");
}
