const TR_MAP: Record<string, string> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
};

/** Turkish lowercase (İ→i, I→ı) using the tr-TR locale. */
export function toLowerTr(s: string): string {
  return s.toLocaleLowerCase("tr-TR");
}

/** Turkish uppercase (i→İ, ı→I) using the tr-TR locale. */
export function toUpperTr(s: string): string {
  return s.toLocaleUpperCase("tr-TR");
}

/**
 * Fold text for FTS, matching and dedupe: tr-lowercase, ç→c ğ→g ı→i İ→i ö→o ş→s ü→u,
 * strip combining marks, collapse whitespace.
 */
export function foldTr(s: string): string {
  return toLowerTr(s)
    .replace(/[çğıöşü]/g, (c) => TR_MAP[c] ?? c)
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}
