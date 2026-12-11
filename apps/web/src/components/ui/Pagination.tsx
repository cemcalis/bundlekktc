// biome-ignore-all lint/suspicious/noArrayIndexKey: static, never-reordered lists (skeletons, decorative art, key points)
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { pageWindow } from "@/lib/pagination";

/**
 * Crawlable pagination: real links (`?page=n` built by `hrefFor`), `rel=prev/next`, current page
 * marked. Pages decide the URL shape; page 1 should link to the clean URL.
 */
export function Pagination({
  page,
  pageCount,
  hrefFor,
  className,
}: {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
  className?: string;
}) {
  const t = useTranslations("Ui.pagination");
  if (pageCount <= 1) return null;
  const item =
    "inline-flex size-11 items-center justify-center rounded-pill text-sm font-semibold tabular-nums transition-colors";
  return (
    <nav aria-label={t("label")} className={cn("flex items-center justify-center gap-1", className)}>
      {page > 1 ? (
        <Link
          href={hrefFor(page - 1)}
          rel="prev"
          aria-label={t("prev")}
          className={cn(item, "hover:bg-bg-sunken")}
        >
          <ChevronLeft aria-hidden className="size-5 rtl:-scale-x-100" />
        </Link>
      ) : null}
      {pageWindow(page, pageCount).map((n, i) =>
        n === "gap" ? (
          <span key={`g${i}`} aria-hidden className="px-1 text-text-3">
            …
          </span>
        ) : (
          <Link
            key={n}
            href={hrefFor(n)}
            aria-label={n === page ? t("current", { n }) : t("page", { n })}
            aria-current={n === page ? "page" : undefined}
            className={cn(
              item,
              n === page ? "bg-brand text-brand-contrast" : "text-text-1 hover:bg-bg-sunken",
            )}
          >
            {n}
          </Link>
        ),
      )}
      {page < pageCount ? (
        <Link
          href={hrefFor(page + 1)}
          rel="next"
          aria-label={t("next")}
          className={cn(item, "hover:bg-bg-sunken")}
        >
          <ChevronRight aria-hidden className="size-5 rtl:-scale-x-100" />
        </Link>
      ) : null}
    </nav>
  );
}

export { LoadMore } from "./LoadMore";
