import { NAMES } from "./names.generated";

/** Display name of a {tr, en} authored item: tr and en are authored, other locales use the generated translation, else en. */
export function pickName(locale: string, n: { tr: string; en: string }): string {
  if (locale === "tr") return n.tr;
  if (locale === "en") return n.en;
  return NAMES[locale]?.[n.en] ?? n.en;
}

export { placeName } from "./place";
