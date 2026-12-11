import { CATEGORIES, type CategorySlug } from "@ada/shared";
import {
  Clapperboard,
  Coffee,
  Cpu,
  Globe,
  Landmark,
  type LucideIcon,
  Newspaper,
  TrendingUp,
  Trophy,
} from "lucide-react";

export const CATEGORY_ICONS: Record<CategorySlug, LucideIcon> = {
  gundem: Newspaper,
  siyaset: Landmark,
  ekonomi: TrendingUp,
  spor: Trophy,
  teknoloji: Cpu,
  yasam: Coffee,
  magazin: Clapperboard,
  dunya: Globe,
};

/** Literal class names so Tailwind can see them. Category color appears ONLY on kickers/fallback art. */
export const CATEGORY_TEXT: Record<CategorySlug, string> = {
  gundem: "text-cat-gundem",
  siyaset: "text-cat-siyaset",
  ekonomi: "text-cat-ekonomi",
  spor: "text-cat-spor",
  teknoloji: "text-cat-teknoloji",
  yasam: "text-cat-yasam",
  magazin: "text-cat-magazin",
  dunya: "text-cat-dunya",
};

/** Gradient endpoints as CSS variables from tokens.css. */
export function categoryGradient(slug: CategorySlug): string {
  return `linear-gradient(135deg, var(--ada-cat-${slug}-grad-a), var(--ada-cat-${slug}-grad-b))`;
}

export function categoryLabel(slug: string, locale: string): string {
  const c = CATEGORIES.find((x) => x.slug === slug);
  if (!c) return slug;
  return locale === "tr" ? c.tr : c.en;
}

export const CATEGORY_SLUG_LIST = CATEGORIES.map((c) => c.slug) as CategorySlug[];
