"use client";

import type { SourceRef } from "@ada/shared";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { Segmented } from "@/components/ui/Segmented";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

export interface CoverageRow {
  source: SourceRef;
  /** The source's own headline. */
  publisherHeadline: string;
  /** Neutral Ada headline for that article (optional; falls back to the publisher headline). */
  neutralHeadline?: string;
  path: string;
  publishedAt: string;
  isFirst?: boolean;
}

/**
 * Story page "who reported what": segmented Tarafsız / Yayıncı başlıkları, rows with SourceBadge,
 * headline, time, "İlk haber" tag on the earliest. No ratings or bias labels. Collapses after 4 rows.
 */
export function CoverageComparison({
  rows,
  locale,
  collapseAfter = 4,
  className,
  now,
}: {
  rows: CoverageRow[];
  locale: string;
  collapseAfter?: number;
  className?: string;
  now?: number;
}) {
  const t = useTranslations("Ui.coverage");
  const [mode, setMode] = useState<"neutral" | "publisher">("neutral");
  const [open, setOpen] = useState(false);
  const shown = open ? rows : rows.slice(0, collapseAfter);
  return (
    <section className={className}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label={t("neutral")}
          value={mode}
          onChange={setMode}
          options={[
            { value: "neutral", label: t("neutral") },
            { value: "publisher", label: t("publisher") },
          ]}
        />
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-md ada-card">
        {shown.map((r) => (
          <li key={r.path}>
            <Link
              href={r.path}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 px-4 py-3 transition-colors hover:bg-bg-sunken sm:grid-cols-[9rem_minmax(0,1fr)_auto]"
            >
              <div className="col-start-1 row-start-1 min-w-0 overflow-hidden sm:pt-0.5">
                <SourceBadge source={r.source} />
              </div>
              <div className="col-span-2 col-start-1 row-start-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
                <p className="font-display text-[1rem] leading-[21px] font-semibold text-text-1">
                  {mode === "neutral" ? (r.neutralHeadline ?? r.publisherHeadline) : r.publisherHeadline}
                </p>
                {r.isFirst ? (
                  <span className="ada-t-overline mt-1.5 inline-block rounded-pill bg-success-soft px-2 py-0.5 text-success">
                    {t("first")}
                  </span>
                ) : null}
              </div>
              <RelativeTime
                iso={r.publishedAt}
                locale={locale}
                now={now}
                className={cn(
                  "ada-t-caption col-start-2 row-start-1 shrink-0 text-text-3 tabular-nums sm:col-start-3 sm:pt-1",
                )}
              />
            </Link>
          </li>
        ))}
      </ul>
      {rows.length > collapseAfter ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="ada-t-label mt-2 min-h-11 text-brand hover:underline"
        >
          {open ? t("showLess") : t("showAll")}
        </button>
      ) : null}
    </section>
  );
}
