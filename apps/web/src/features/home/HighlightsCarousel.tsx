"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

/**
 * "Öne Çıkanlar" carousel with peeking cards: native scroll-snap (no JS animation, transform-free, works with
 * touch, wheel and keyboard), arrow buttons from md up, dot indicator. Smooth scrolling only when the user does
 * not prefer reduced motion. Server-rendered cards arrive as `items`; nothing here changes layout after hydration.
 */
export function HighlightsCarousel({ label, items }: { label: string; items: ReactNode[] }) {
  const t = useTranslations("Engage");
  const track = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);

  const onScroll = useCallback(() => {
    const el = track.current;
    if (!el || el.children.length === 0) return;
    const first = el.children[0] as HTMLElement;
    const step = first.offsetWidth + 16;
    const rtl = getComputedStyle(el).direction === "rtl";
    const pos = Math.abs(el.scrollLeft) * (rtl ? 1 : 1);
    setActive(Math.min(items.length - 1, Math.max(0, Math.round(pos / step))));
  }, [items.length]);

  useEffect(() => {
    onScroll();
  }, [onScroll]);

  const go = (dir: -1 | 1) => {
    const el = track.current;
    if (!el) return;
    const first = el.children[0] as HTMLElement | undefined;
    const step = (first?.offsetWidth ?? 320) + 16;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rtl = getComputedStyle(el).direction === "rtl";
    const dx = dir * step * (rtl ? -1 : 1);
    el.scrollBy({ left: dx, behavior: reduce ? "auto" : "smooth" }); // ada-allow-physical: DOM scrollBy option
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: carousel landmark (a fieldset would add form semantics)
    <div
      className="ada-carousel-wrap relative"
      role="group"
      aria-roledescription="carousel"
      aria-label={label}
    >
      <ul
        ref={track}
        onScroll={onScroll}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region must be keyboard reachable
        tabIndex={0}
        className="ada-carousel ada-no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-1 md:mx-0 md:px-0 md:scroll-px-0"
      >
        {items.map((card, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: static server-rendered slides
            key={i}
            aria-roledescription="slide"
            aria-label={`${i + 1} / ${items.length}`}
            className="ada-carousel-slide flex shrink-0 basis-[86%] snap-start sm:basis-[58%] lg:basis-[44%]"
          >
            {card}
          </li>
        ))}
      </ul>
      {items.length > 1 ? (
        <div className="ada-carousel-nav mt-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" aria-hidden>
            {items.map((_, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: static dots
                key={i}
                className={`h-1.5 rounded-pill transition-[width,background-color] ${
                  i === active ? "w-5 bg-brand" : "w-1.5 bg-border-strong"
                }`}
              />
            ))}
          </div>
          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={active === 0}
              aria-label={t("carouselPrev")}
              className="ada-press inline-flex size-11 items-center justify-center rounded-pill border border-border-strong text-text-1 hover:bg-bg-sunken disabled:opacity-40"
            >
              <ChevronLeft aria-hidden className="size-5 rtl:-scale-x-100" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={active >= items.length - 1}
              aria-label={t("carouselNext")}
              className="ada-press inline-flex size-11 items-center justify-center rounded-pill border border-border-strong text-text-1 hover:bg-bg-sunken disabled:opacity-40"
            >
              <ChevronRight aria-hidden className="size-5 rtl:-scale-x-100" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
