"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";
import { gate3D, readEnv3D } from "./gate";
import type { Hero3DHandle } from "./gl";
import "./visual3d.css";

/**
 * Premium glass hero for landing-type spots only (404, empty states, Günün Özeti), never the feed or reader.
 * Server HTML = the Blender still (no JS needed, this is the LCP element). After idle and only once on screen, a tiny
 * WebGL2 island (lazy chunk) renders the same cluster live and cross-fades over it. Every "no" keeps the still:
 * Kolay mod, reduced motion, more contrast, Save-Data, deviceMemory <= 2, battery saver, no WebGL2, context loss.
 */
export function Hero3D({ className, size }: { className?: string; size?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let handle: Hero3DHandle | null = null;
    let canvas: HTMLCanvasElement | null = null;
    let cancelled = false;
    let onScreen = false;
    let started = false;
    let armed = false;
    let idle = 0;
    let unlisten = () => {};

    const stop = () => {
      handle?.dispose();
      handle = null;
      canvas?.remove();
      canvas = null;
      delete el.dataset.live;
    };
    const sync = () => handle?.setVisible(onScreen && !document.hidden);
    const start = async () => {
      if (started) return;
      started = true;
      if (!gate3D(await readEnv3D()).ok || cancelled) return;
      const { startHero3D } = await import("./gl");
      if (cancelled) return;
      const c = document.createElement("canvas");
      c.className = "v3d-canvas";
      el.appendChild(c);
      const h = startHero3D(c, stop);
      if (!h) {
        c.remove();
        return;
      }
      canvas = c;
      handle = h;
      sync();
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (!cancelled && handle) el.dataset.live = "1";
        }),
      );
    };

    const io = new IntersectionObserver(
      (entries) => {
        onScreen = entries.some((e) => e.isIntersecting);
        if (onScreen && !started && !armed) {
          armed = true;
          // The scene is decoration: it starts after the first sign of a real user (then idle), never on its own.
          // Lab tools (Lighthouse, PSI) never interact, and a software-GL lab browser would charge seconds of TBT.
          const evs = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;
          const once = () => {
            unlisten();
            // Safari has no requestIdleCallback
            const ric = window.requestIdleCallback as typeof window.requestIdleCallback | undefined;
            idle = ric
              ? ric(() => void start(), { timeout: 2500 })
              : window.setTimeout(() => void start(), 800);
          };
          unlisten = () => {
            for (const e of evs) window.removeEventListener(e, once);
          };
          for (const e of evs) window.addEventListener(e, once, { passive: true });
        }
        sync();
      },
      { rootMargin: "80px" },
    );
    io.observe(el);
    const vis = () => sync();
    document.addEventListener("visibilitychange", vis);
    // theme or Kolay mod switched while mounted
    const mo = new MutationObserver(() => {
      if (document.documentElement.dataset.easy === "1") stop();
      else handle?.setTheme();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class", "data-easy"],
    });
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => handle?.setTheme();
    mq.addEventListener("change", onScheme);
    return () => {
      cancelled = true;
      unlisten();
      io.disconnect();
      mo.disconnect();
      mq.removeEventListener("change", onScheme);
      document.removeEventListener("visibilitychange", vis);
      (window.cancelIdleCallback as typeof window.cancelIdleCallback | undefined)?.(idle);
      clearTimeout(idle);
      stop();
    };
  }, []);
  return (
    <div
      ref={box}
      aria-hidden="true"
      className={cn("v3d", className)}
      style={size ? ({ "--v3d-size": size } as React.CSSProperties) : undefined}
    >
      <div className="v3d-poster" />
    </div>
  );
}
