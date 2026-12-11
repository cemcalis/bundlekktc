"use client";

import { type ReactNode, useRef } from "react";
import { cn } from "@/lib/cn";
import { useLiquidIndicator } from "@/lib/motion/useLiquidIndicator";

/** The liquid glass pill + trailing halo (decorative; see lib/motion/useLiquidIndicator). */
export function LiquidPill({
  pillRef,
  haloRef,
}: {
  pillRef: React.RefObject<HTMLSpanElement | null>;
  haloRef: React.RefObject<HTMLSpanElement | null>;
}) {
  return (
    <>
      <span ref={haloRef} aria-hidden className="ada-liquid-halo" />
      <span ref={pillRef} aria-hidden className="ada-liquid-pill" />
    </>
  );
}

/**
 * Generic link-tab strip for server-rendered pages (search types, hub filters...): children are plain
 * links carrying `aria-current="page"`; the pill follows whichever one is current (attribute changes are observed).
 * Give the links `relative z-[1] shrink-0 whitespace-nowrap` and a min-h-11.
 */
export function LiquidNav({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const { pillRef, haloRef } = useLiquidIndicator(hostRef);
  return (
    <nav aria-label={label} className={cn("relative", className)}>
      <div
        ref={hostRef}
        data-pill-host=""
        className="ada-no-scrollbar relative flex gap-1 overflow-x-auto overscroll-x-contain"
      >
        <LiquidPill pillRef={pillRef} haloRef={haloRef} />
        {children}
      </div>
    </nav>
  );
}
