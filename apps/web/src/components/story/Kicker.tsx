import type { CategorySlug } from "@ada/shared";
import { CATEGORY_ICONS, CATEGORY_TEXT, categoryLabel } from "@/lib/categories";
import { cn } from "@/lib/cn";

/** Category icon + OVERLINE. Category colour lives only here (and fallback art). */
export function Kicker({
  category,
  locale,
  onImage = false,
  className,
}: {
  category: CategorySlug;
  locale: string;
  /** White text on hero images. */
  onImage?: boolean;
  className?: string;
}) {
  const Icon = CATEGORY_ICONS[category];
  return (
    <span
      className={cn(
        "ada-t-label-sm inline-flex items-center gap-1.5 font-bold",
        onImage ? "text-white" : CATEGORY_TEXT[category],
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" strokeWidth={2} />
      {categoryLabel(category, locale)}
    </span>
  );
}
