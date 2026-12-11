import { Sparkles, Star, TrendingUp } from "lucide-react";
import { getHomeCopy } from "./copy";
import type { LabelKind } from "./labels";

const ICON = { mostRead: TrendingUp, forYou: Sparkles, featured: Star } as const;

/** Small honest label on a card (rules in labels.ts). Server-safe: plain markup, copy by locale. */
export function LabelChip({ kind, locale }: { kind: LabelKind; locale: string }) {
  const c = getHomeCopy(locale);
  const text = kind === "mostRead" ? c.labelMostRead : kind === "forYou" ? c.labelForYou : c.labelFeatured;
  const Icon = ICON[kind];
  return (
    <span className="ada-t-label-sm inline-flex items-center gap-1 rounded-pill bg-brand-soft px-2 py-0.5 font-bold text-brand-soft-text">
      <Icon aria-hidden className="size-3" fill={kind === "featured" ? "currentColor" : "none"} />
      {text}
    </span>
  );
}
