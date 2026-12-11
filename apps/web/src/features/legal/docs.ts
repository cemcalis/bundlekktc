import generated from "./generated.json";

export type Doc = { title: string; html: string; placeholders: string[]; draft: boolean };
export type LegalSlug = keyof typeof generated;
const docs = generated as unknown as Record<string, Record<string, Doc>>;

/** English text when it exists, Turkish otherwise (flagged). */
export function legalDoc(slug: LegalSlug, locale: string): { doc: Doc; fallback: boolean } {
  const d = docs[slug] ?? {};
  if (locale !== "tr" && d.en) return { doc: d.en, fallback: false };
  return { doc: d.tr as Doc, fallback: locale !== "tr" };
}
