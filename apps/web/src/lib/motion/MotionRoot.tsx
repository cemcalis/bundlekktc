"use client";

import { useEffect } from "react";

/**
 * One delegated pointer listener for hover-capable devices (renders nothing):
 *  - `[data-sheen]`: writes --mx/--my so the specular sheen (.ada-sheen::after) follows the pointer.
 *  - `[data-magnetic]`: eases the element a few px toward the pointer (the `translate` property, so it composes with press scale), springs back on leave.
 * Touch devices and reduced motion never attach it.
 */
export function MotionRoot() {
  useEffect(() => {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let last: PointerEvent | null = null;
    let magnet: HTMLElement | null = null;

    const frame = () => {
      raf = 0;
      const e = last;
      if (!e) return;
      const target = e.target instanceof Element ? e.target : null;
      const sheen = target?.closest<HTMLElement>("[data-sheen]");
      if (sheen) {
        const r = sheen.getBoundingClientRect();
        sheen.style.setProperty("--mx", `${e.clientX - r.left}px`);
        sheen.style.setProperty("--my", `${e.clientY - r.top}px`);
      }
      const m = reduce.matches ? null : (target?.closest<HTMLElement>("[data-magnetic]") ?? null);
      if (magnet && magnet !== m) release(magnet);
      if (m) {
        const r = m.getBoundingClientRect();
        const dx = ((e.clientX - (r.left + r.width / 2)) / r.width) * 8;
        const dy = ((e.clientY - (r.top + r.height / 2)) / r.height) * 8;
        m.style.setProperty("--mgx", `${dx.toFixed(2)}px`);
        m.style.setProperty("--mgy", `${dy.toFixed(2)}px`);
      }
      magnet = m;
    };
    const release = (el: HTMLElement) => {
      el.style.removeProperty("--mgx");
      el.style.removeProperty("--mgy");
    };
    const onMove = (e: PointerEvent) => {
      last = e;
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const onLeave = () => {
      if (magnet) release(magnet);
      magnet = null;
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
