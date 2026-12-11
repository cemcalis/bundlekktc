"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

/**
 * "Yeni haberler" pill (DESIGN §6). Drops in with a springy bounce, the count bumps in place when it changes,
 * auto-hides after `hideAfterMs`, tap = `onPress` (scroll to top). One pill, aria-live polite.
 * Glass-on-image dark tint keeps the white label >= 4.5:1 over any feed content.
 */
export function NewItemsPill({
  count,
  label,
  onPress,
  onHide,
  hideAfterMs = 8000,
  className,
}: {
  count: number;
  /** already-localised text, e.g. "3 yeni haber" */
  label: string;
  onPress: () => void;
  onHide?: () => void;
  hideAfterMs?: number;
  className?: string;
}) {
  const textRef = useRef<HTMLSpanElement>(null);
  const first = useRef(true);

  // biome-ignore lint/correctness/useExhaustiveDependencies: restart the timer and bump on every count change
  useEffect(() => {
    if (first.current) {
      first.current = false;
    } else {
      const el = textRef.current;
      el?.classList.remove("ada-bump");
      void el?.offsetWidth; // restart the animation
      el?.classList.add("ada-bump");
    }
    const id = setTimeout(() => onHide?.(), hideAfterMs);
    return () => clearTimeout(id);
  }, [count, hideAfterMs, onHide]);

  if (count <= 0) return null;
  return (
    <div
      aria-live="polite"
      className={cn(
        "ada-pill-drop fixed start-1/2 top-[calc(env(safe-area-inset-top)+12px)] z-[var(--ada-z-toast)]",
        className,
      )}
    >
      <button
        type="button"
        onClick={onPress}
        className="ada-press ada-glass ada-glass-image inline-flex min-h-11 items-center gap-2 rounded-pill px-4 text-sm font-bold"
      >
        <ArrowUp aria-hidden className="size-4" />
        <span ref={textRef} className="inline-block tabular-nums">
          {label}
        </span>
      </button>
    </div>
  );
}
