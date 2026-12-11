"use client";

import { useLayoutEffect, useRef } from "react";
import { prefersReducedMotion } from "./reduced";
import { animateSpring } from "./spring";

/**
 * FLIP list motion: children marked `data-flip="<stable key>"` glide from their previous position to the new one
 * (spring, transform only) whenever `trigger` changes; new keys pop in. The same key in two containers (a suggestion
 * chip that becomes a followed item) flies between them. Positions are measured relative to the root, so scrolling
 * between renders does not distort the motion. Reduced motion: no animation.
 */
export function useFlip<T extends HTMLElement>(trigger: unknown) {
  const ref = useRef<T>(null);
  const prev = useRef<Map<string, { x: number; y: number }>>(new Map());

  // biome-ignore lint/correctness/useExhaustiveDependencies: `trigger` is the only input
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const origin = root.getBoundingClientRect();
    const next = new Map<string, { x: number; y: number }>();
    const reduced = prefersReducedMotion();
    for (const el of root.querySelectorAll<HTMLElement>("[data-flip]")) {
      const key = el.dataset.flip;
      if (!key) continue;
      const r = el.getBoundingClientRect();
      const pos = { x: r.left - origin.left, y: r.top - origin.top };
      next.set(key, pos);
      if (reduced || prev.current.size === 0) continue;
      const before = prev.current.get(key);
      if (before) {
        const dx = before.x - pos.x;
        const dy = before.y - pos.y;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1)
          animateSpring(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], "soft");
      } else {
        animateSpring(
          el,
          [
            { opacity: 0, transform: "scale(0.9)" },
            { opacity: 1, transform: "none" },
          ],
          "bouncy",
        );
      }
    }
    prev.current = next;
  }, [trigger]);

  return ref;
}
