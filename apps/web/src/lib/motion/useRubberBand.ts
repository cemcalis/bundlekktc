"use client";

import { type RefObject, useEffect } from "react";
import { animateSpring } from "./spring";

/**
 * Edge elasticity for horizontal rails (touch). When the rail is already at an edge and the finger keeps pulling,
 * the track follows with resistance (translateX, damped), and springs back on release. Native scrolling is
 * untouched (listeners are passive), so there is no scroll-jank risk. Skipped under reduced motion.
 */
export function useRubberBand(
  scrollerRef: RefObject<HTMLElement | null>,
  trackRef: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    const scroller = scrollerRef.current;
    const track = trackRef.current;
    if (!scroller || !track || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let startX = 0;
    let active = false;
    let offset = 0;
    const MAX = 44;
    const dir = () => (getComputedStyle(scroller).direction === "rtl" ? -1 : 1);

    const atStart = () => (dir() === 1 ? scroller.scrollLeft <= 0 : scroller.scrollLeft >= -0.5);
    const atEnd = () => Math.abs(scroller.scrollLeft) + scroller.clientWidth >= scroller.scrollWidth - 1;

    const onStart = (e: TouchEvent) => {
      startX = e.touches[0]?.clientX ?? 0;
      active = true;
    };
    const onMove = (e: TouchEvent) => {
      if (!active) return;
      const dx = (e.touches[0]?.clientX ?? startX) - startX;
      const pullingStart = dx * dir() > 0 && atStart();
      const pullingEnd = dx * dir() < 0 && atEnd();
      if (pullingStart || pullingEnd) {
        offset = Math.sign(dx) * Math.min(MAX, Math.abs(dx) ** 0.82 * 0.9);
        track.style.transform = `translateX(${offset}px)`;
      } else if (offset !== 0) {
        offset = 0;
        track.style.transform = "";
      }
    };
    const onEnd = () => {
      active = false;
      if (offset === 0) return;
      const from = offset;
      offset = 0;
      animateSpring(
        track,
        [{ transform: `translateX(${from}px)` }, { transform: "translateX(0px)" }],
        "bouncy",
      )
        ?.finished.then(() => {
          track.style.transform = "";
        })
        .catch(() => {});
    };
    scroller.addEventListener("touchstart", onStart, { passive: true });
    scroller.addEventListener("touchmove", onMove, { passive: true });
    scroller.addEventListener("touchend", onEnd, { passive: true });
    scroller.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      scroller.removeEventListener("touchstart", onStart);
      scroller.removeEventListener("touchmove", onMove);
      scroller.removeEventListener("touchend", onEnd);
      scroller.removeEventListener("touchcancel", onEnd);
    };
  }, [scrollerRef, trackRef]);
}
