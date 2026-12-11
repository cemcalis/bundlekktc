"use client";

import * as TabsPrimitive from "@radix-ui/react-tabs";
import { useLocale } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { dirOf } from "@/i18n/locales";
import { usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { useLiquidIndicator } from "@/lib/motion/useLiquidIndicator";
import { useRubberBand } from "@/lib/motion/useRubberBand";
import { isTabActive, type LinkTab } from "@/lib/nav";
import { IntentLink } from "./IntentLink";
import { LiquidPill } from "./LiquidNav";

/* ------------------------------------------------------------------ Radix tabs (in-page panels) */

/** Radix defaults to dir="ltr" (arrow keys, roving order): follow the page language instead. */
export function Tabs(props: TabsPrimitive.TabsProps) {
  return <TabsPrimitive.Root dir={dirOf(useLocale())} {...props} />;
}
export const TabsContent = TabsPrimitive.Content;

export function TabsList({ className, children, ...rest }: TabsPrimitive.TabsListProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const { pillRef, haloRef } = useLiquidIndicator(hostRef);
  return (
    <TabsPrimitive.List
      ref={hostRef}
      data-pill-host=""
      className={cn("ada-no-scrollbar relative flex gap-1 overflow-x-auto border-b border-border", className)}
      {...rest}
    >
      <LiquidPill pillRef={pillRef} haloRef={haloRef} />
      {children}
    </TabsPrimitive.List>
  );
}

export function TabsTrigger({ className, ...rest }: TabsPrimitive.TabsTriggerProps) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "ada-t-label relative z-[1] min-h-11 shrink-0 rounded-pill px-4 text-text-2 transition-colors duration-[var(--ada-dur-fast)] hover:text-text-1 data-[state=active]:text-text-1",
        className,
      )}
      {...rest}
    />
  );
}

/* ------------------------------------------------------------------ Link tabs (route navigation) */

/**
 * Category tabs: the active tab sits on a liquid glass pill that glides (spring + stretch) between tabs,
 * scroll-snap, soft edge fades, the active tab scrolls into view, touch rails stretch elastically at the ends.
 */
export function LinkTabs({ tabs, label, className }: { tabs: LinkTab[]; label: string; className?: string }) {
  const pathname = usePathname();
  // optimistic: the pill starts gliding on press, not after the route has rendered
  const [pending, setPending] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: clear the optimistic target once the route changed
  useEffect(() => setPending(null), [pathname]);
  const current = pending ?? pathname;
  const scrollerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const { pillRef, haloRef } = useLiquidIndicator(trackRef, current);
  useRubberBand(scrollerRef, trackRef);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-center on route change only
  useEffect(() => {
    const el = trackRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    el?.scrollIntoView({ inline: "center", block: "nearest", behavior: "auto" });
  }, [pathname]);

  return (
    <nav aria-label={label} className={cn("relative", className)}>
      <div
        ref={scrollerRef}
        className="ada-no-scrollbar snap-x snap-proximity scroll-px-4 overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-20px),transparent)] rtl:[mask-image:linear-gradient(to_left,transparent,black_12px,black_calc(100%-20px),transparent)]"
      >
        <div ref={trackRef} data-pill-host="" className="relative flex w-max min-w-full">
          <LiquidPill pillRef={pillRef} haloRef={haloRef} />
          <ul className="relative z-[1] flex gap-1">
            {tabs.map((t) => {
              const active = isTabActive(current, t);
              return (
                <li key={t.href} className="snap-start">
                  <IntentLink
                    href={t.href}
                    onClick={() => setPending(t.href)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "ada-t-label relative flex min-h-11 items-center px-3.5 whitespace-nowrap transition-colors duration-[var(--ada-dur-fast)]",
                      active ? "text-brand-soft-text" : "text-text-2 hover:text-text-1",
                    )}
                  >
                    {t.label}
                  </IntentLink>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </nav>
  );
}
