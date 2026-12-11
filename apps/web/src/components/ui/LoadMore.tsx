"use client";

import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import type { MouseEvent } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { buttonClasses } from "./Button";

/**
 * "Daha fazla haber": a real link to the next page (works without JS and for crawlers) that the
 * client upgrades to in-place loading via `onLoadMore`. `end` renders the calm "Bugünlük bu kadar".
 */
export function LoadMore({
  nextHref,
  onLoadMore,
  loading = false,
  end = false,
  endHref,
  className,
}: {
  nextHref?: string;
  onLoadMore?: () => void;
  loading?: boolean;
  end?: boolean;
  /** Link shown with the end-of-feed message ("Daha eski haberler"). */
  endHref?: string;
  className?: string;
}) {
  const t = useTranslations("Ui.pagination");
  if (end) {
    return (
      <div className={cn("flex flex-col items-center gap-3 py-8 text-center", className)}>
        <p className="font-display text-lg font-semibold text-text-2">{t("endOfFeed")}</p>
        {endHref ? (
          <Link href={endHref} className={buttonClasses({ variant: "secondary" })}>
            {t("older")}
          </Link>
        ) : null}
      </div>
    );
  }
  const click = (e: MouseEvent) => {
    if (onLoadMore) {
      e.preventDefault();
      if (!loading) onLoadMore();
    }
  };
  return (
    <div className={cn("flex justify-center py-6", className)}>
      <Link
        href={nextHref ?? "#"}
        onClick={click}
        aria-busy={loading || undefined}
        className={buttonClasses({ variant: "secondary", size: "lg" })}
      >
        {loading ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : null}
        {t("more")}
      </Link>
    </div>
  );
}
