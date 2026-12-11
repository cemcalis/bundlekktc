import { CATEGORIES, pickName } from "@ada/shared";

/** Localised category label (tr/en authored; other locales fall back to en). */
export function categoryLabel(slug: string, locale: string): string {
  const c = CATEGORIES.find((x) => x.slug === slug);
  if (!c) return slug;
  return pickName(locale, c);
}
