"use client";

import type { ComponentProps } from "react";
import { useRef } from "react";
import { Link, useRouter } from "@/i18n/navigation";

/**
 * `Link` that prefetches on intent (pointer enter, first touch, keyboard focus) instead of when it scrolls into the viewport.
 * Perf: the default viewport prefetch fired ~25 RSC requests in the first seconds of the home page (nav tabs, search, cards),
 * and every response ran router/React work on the main thread (TBT) and kept the network busy past TTI. Navigation still
 * gets its head start, and nothing is requested for links the visitor never approaches. docs/PERFORMANCE.md.
 */
export function IntentLink({
  href,
  onPointerEnter,
  onTouchStart,
  onFocus,
  ...rest
}: ComponentProps<typeof Link>) {
  const router = useRouter();
  const warmed = useRef(false);
  const warm = () => {
    if (warmed.current) return;
    warmed.current = true;
    try {
      router.prefetch(href as Parameters<typeof router.prefetch>[0]);
    } catch {
      /* best effort */
    }
  };
  return (
    <Link
      href={href}
      prefetch={false}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        warm();
      }}
      onTouchStart={(e) => {
        onTouchStart?.(e);
        warm();
      }}
      onFocus={(e) => {
        onFocus?.(e);
        warm();
      }}
      {...rest}
    />
  );
}
