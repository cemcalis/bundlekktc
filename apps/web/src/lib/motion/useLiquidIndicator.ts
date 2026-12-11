"use client";

import { type RefObject, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { animateSpring } from "./spring";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Liquid selection pill: a glass pill (+ a softer halo that trails it) glides to the active item with a
 * springy overshoot, stretching while it travels. Transform-only (translateX + scaleX), so it stays on
 * the compositor. The host gets `data-pill="ready"` once measured; before that (SSR / no JS) CSS paints the
 * active item itself, so there is never an empty state.
 *
 * Usage: host has `data-pill-host`, `position: relative`, and renders `<span ref={pillRef} class="ada-liquid-pill"/>`
 * and `<span ref={haloRef} class="ada-liquid-halo"/>` as direct children.
 */
export function useLiquidIndicator(
  hostRef: RefObject<HTMLElement | null>,
  /** optional extra trigger (e.g. pathname); attribute changes inside the host are observed automatically */
  activeKey?: unknown,
  selector = '[aria-current="page"],[data-state="active"],[aria-checked="true"]',
) {
  const pillRef = useRef<HTMLSpanElement>(null);
  const haloRef = useRef<HTMLSpanElement>(null);
  const prev = useRef<{ x: number; w: number } | null>(null);

  const place = useCallback(
    (animate: boolean) => {
      const host = hostRef.current;
      const pill = pillRef.current;
      const halo = haloRef.current;
      const active = host?.querySelector<HTMLElement>(selector);
      if (!host || !pill || !halo) return;
      // hidden variant (e.g. the lg:hidden twin of a responsive nav): nothing to measure
      if (host.offsetWidth === 0) {
        host.removeAttribute("data-pill");
        prev.current = null;
        return;
      }
      if (!active) {
        host.removeAttribute("data-pill");
        prev.current = null;
        return;
      }
      const x = active.offsetLeft;
      const w = active.offsetWidth;
      const p = prev.current;
      for (const el of [pill, halo]) {
        el.style.width = `${w}px`;
        el.style.transform = `translateX(${x}px)`;
      }
      host.setAttribute("data-pill", "ready");
      if (animate && p && (p.x !== x || p.w !== w)) {
        const from = (s: number) => `translateX(${p.x}px) scaleX(${(p.w / w) * s})`;
        // stretch toward the destination mid-flight (squash and stretch), settle with overshoot
        const dist = Math.abs(x - p.x);
        const stretch = 1 + Math.min(dist / 600, 0.28);
        animateSpring(
          pill,
          [{ transform: from(1) }, { transform: `translateX(${x}px) scaleX(1)` }],
          "liquid",
        );
        animateSpring(
          halo,
          [
            { transform: from(1) },
            { transform: `translateX(${x}px) scaleX(${stretch})`, offset: 0.5 },
            { transform: `translateX(${x}px) scaleX(1)` },
          ],
          "soft",
          { delay: 70 },
        );
      }
      prev.current = { x, w };
    },
    [hostRef, selector],
  );

  // Changes of the active item place synchronously (so the glide starts in the same frame as the press).
  // The initial placement is deferred to the ResizeObserver's first callback (after layout, post-hydration): measuring inside the commit forced a layout per
  // pill during hydration (+85 ms style/layout on a legal page in Lighthouse).
  const mounted = useRef(false);
  useIsoLayoutEffect(() => {
    if (mounted.current) place(true);
  }, [activeKey, place]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: activeKey re-attaches the observers to the new active item
  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === "undefined") return;
    mounted.current = true;
    const ro = new ResizeObserver(() => place(false));
    ro.observe(host);
    const mo = new MutationObserver(() => place(true));
    mo.observe(host, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "aria-current", "aria-checked"],
    });
    const active = host.querySelector(selector);
    if (active) ro.observe(active);
    if (document.fonts && document.fonts.status !== "loaded")
      document.fonts.ready.then(() => place(false)).catch(() => {});
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [hostRef, place, selector, activeKey]);

  return { pillRef, haloRef };
}
