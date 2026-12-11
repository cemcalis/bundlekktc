/** Place names (KKTC districts and towns) stay in their Turkish spelling in every non-English locale (glossary rule). */
export function placeName(locale: string, n: { tr: string; en: string }): string {
  return locale === "en" ? n.en : n.tr;
}
