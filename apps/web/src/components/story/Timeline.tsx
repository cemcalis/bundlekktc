// biome-ignore-all lint/suspicious/noArrayIndexKey: static, never-reordered lists (skeletons, decorative art, key points)
"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { formatClock } from "@/lib/format";

export interface TimelineItem {
  at: string;
  text: string;
  sourceName: string;
  path?: string;
}

/** Newest-first timeline: 2px rail, 12px nodes (first = current, filled brand), collapsed after 3. */
export function Timeline({
  items,
  locale,
  updatedAt,
  collapseAfter = 3,
  className,
}: {
  items: TimelineItem[];
  locale: string;
  /** Preformatted "15:07" shown as "Güncellendi 15:07" on the first node. */
  updatedAt?: string;
  collapseAfter?: number;
  className?: string;
}) {
  const t = useTranslations("Ui.timeline");
  const [open, setOpen] = useState(false);
  const shown = open ? items : items.slice(0, collapseAfter);
  return (
    <div className={className}>
      <ol className="relative">
        {shown.map((it, i) => {
          const current = i === 0;
          const body = (
            <>
              <span className="ada-t-label-sm block text-text-2 tabular-nums">
                {formatClock(it.at, locale)}
                {current && updatedAt ? (
                  <span className="ms-2 text-brand">{t("updatedAt", { time: updatedAt })}</span>
                ) : null}
              </span>
              <span className="ada-t-body mt-0.5 block text-text-1">{it.text}</span>
              <span className="ada-t-caption mt-0.5 block text-text-3">{it.sourceName}</span>
            </>
          );
          return (
            <li key={`${it.at}-${i}`} className="relative ps-7 pb-6 last:pb-0">
              {i < shown.length - 1 ? (
                <span aria-hidden className="absolute start-[5px] top-4 -bottom-0 w-0.5 bg-border" />
              ) : null}
              <span
                aria-hidden
                className={cn(
                  "absolute start-0 top-1 size-3 rounded-pill border-2",
                  current ? "border-brand bg-brand" : "border-border-strong bg-bg",
                )}
              />
              {it.path ? (
                <Link href={it.path} className="block rounded-sm hover:underline">
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ol>
      {items.length > collapseAfter ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="ada-t-label mt-3 min-h-11 ps-7 text-brand hover:underline"
        >
          {open ? t("less") : t("more")}
        </button>
      ) : null}
    </div>
  );
}
