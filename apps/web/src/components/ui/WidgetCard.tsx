import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { intlTagOf } from "@/i18n/locales";
import { cn } from "@/lib/cn";
import { Skeleton } from "./Skeleton";

/**
 * Service-widget shell (weather, FX, prayer, pharmacy, holiday...). Gives every widget the same
 * header, source line, "Son kontrol hh:mm", stale treatment (62% opacity + "Eski veri") and
 * loading skeleton. Content is injected by the page that owns the data.
 */
export function WidgetCard({
  title,
  icon: Icon,
  source,
  checkedAt,
  stale = false,
  loading = false,
  action,
  children,
  className,
}: {
  title: string;
  icon?: LucideIcon;
  source?: string;
  /** Preformatted time, e.g. "14:32". */
  checkedAt?: string;
  stale?: boolean;
  loading?: boolean;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const t = useTranslations("Ui.widget");
  return (
    <section
      aria-label={title}
      aria-busy={loading || undefined}
      data-sheen=""
      className={cn("ada-card ada-sheen rounded-lg p-4", className)}
    >
      <header className="mb-3 flex items-center gap-2">
        {Icon ? (
          <span className="inline-flex size-8 items-center justify-center rounded-pill bg-brand-soft text-brand-soft-text">
            <Icon aria-hidden className="size-[18px]" />
          </span>
        ) : null}
        <h3 className="ada-t-label flex-1 truncate">{title}</h3>
        {stale ? (
          <span className="ada-t-label-sm inline-flex items-center gap-1 rounded-pill bg-warning-soft px-2 py-0.5 text-warning">
            <TriangleAlert aria-hidden className="size-3" />
            {t("stale")}
          </span>
        ) : null}
        {action}
      </header>
      <div className={cn(stale && "opacity-[0.62]")}>
        {loading ? (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">{t("loading")}</span>
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-3.5 w-[70%]" />
            <Skeleton className="h-3.5 w-[50%]" />
          </div>
        ) : (
          children
        )}
      </div>
      {source || checkedAt ? (
        <footer className="ada-t-caption mt-3 flex flex-wrap justify-between gap-x-3 text-text-3">
          {source ? <span>{t("source", { source })}</span> : <span />}
          {checkedAt ? <span className="tabular-nums">{t("lastChecked", { time: checkedAt })}</span> : null}
        </footer>
      ) : null}
    </section>
  );
}

/** Price change chip: ArrowUpRight (success) / ArrowDownRight (terracotta, never red). */
export function ChangeChip({ value, className }: { value: number; className?: string }) {
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  const intl = intlTagOf(useLocale());
  return (
    <span
      className={cn(
        "ada-t-label-sm inline-flex items-center gap-0.5 rounded-pill px-2 py-0.5 tabular-nums",
        up ? "bg-success-soft text-success" : "bg-accent-soft text-accent-text",
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {Math.abs(value).toLocaleString(intl, { maximumFractionDigits: 2 })}%
    </span>
  );
}

/** Horizontal scrolling strip container for header widgets (FX ticker etc.). */
export function WidgetsStrip({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={label}
      className={cn(
        "ada-widgets-strip border-b border-border bg-[color-mix(in_srgb,var(--ada-surface)_60%,transparent)]",
        className,
      )}
    >
      <div className="ada-container">
        <ul className="ada-no-scrollbar flex items-center gap-5 overflow-x-auto py-2">{children}</ul>
      </div>
    </section>
  );
}

export function StripItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <li className={cn("ada-t-label-sm flex shrink-0 items-center gap-1.5 tabular-nums", className)}>
      {children}
    </li>
  );
}
