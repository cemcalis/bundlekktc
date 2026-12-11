export const CATEGORY_SLUGS = [
  "gundem",
  "siyaset",
  "ekonomi",
  "spor",
  "teknoloji",
  "yasam",
  "magazin",
  "dunya",
] as const;
export type CategorySlug = (typeof CATEGORY_SLUGS)[number];

/** `colorKey` names a design-token role (never a hex value); tokens package maps it to colors. */
export interface CategoryDef {
  slug: CategorySlug;
  tr: string;
  en: string;
  colorKey: string;
  icon: string;
}

export const CATEGORIES: readonly CategoryDef[] = [
  { slug: "gundem", tr: "Gündem", en: "News", colorKey: "category.gundem", icon: "newspaper" },
  { slug: "siyaset", tr: "Siyaset", en: "Politics", colorKey: "category.siyaset", icon: "landmark" },
  { slug: "ekonomi", tr: "Ekonomi", en: "Economy", colorKey: "category.ekonomi", icon: "trending-up" },
  { slug: "spor", tr: "Spor", en: "Sports", colorKey: "category.spor", icon: "trophy" },
  {
    slug: "teknoloji",
    tr: "Bilim & Teknoloji",
    en: "Science & Tech",
    colorKey: "category.teknoloji",
    icon: "cpu",
  },
  { slug: "yasam", tr: "Yaşam", en: "Life", colorKey: "category.yasam", icon: "heart" },
  {
    slug: "magazin",
    tr: "Magazin & Kültür-Sanat",
    en: "Culture & Entertainment",
    colorKey: "category.magazin",
    icon: "sparkles",
  },
  { slug: "dunya", tr: "Dünya", en: "World", colorKey: "category.dunya", icon: "globe" },
];

/** Pseudo-views: feed filters, not stored categories and not top-level article URL prefixes. */
export const PSEUDO_VIEWS = ["son-dakika", "populer", "one-cikanlar"] as const;
export type PseudoView = (typeof PSEUDO_VIEWS)[number];

export const CATEGORY_BY_SLUG: Record<CategorySlug, CategoryDef> = Object.fromEntries(
  CATEGORIES.map((c) => [c.slug, c]),
) as Record<CategorySlug, CategoryDef>;

export function isCategorySlug(s: string): s is CategorySlug {
  return (CATEGORY_SLUGS as readonly string[]).includes(s);
}
