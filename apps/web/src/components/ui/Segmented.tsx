// biome-ignore-all lint/a11y/useSemanticElements: ARIA widget roles (radiogroup/tablist/dialog) are required by the design; native elements cannot express them
"use client";

import { type KeyboardEvent, type ReactNode, useRef } from "react";
import { cn } from "@/lib/cn";
import { useLiquidIndicator } from "@/lib/motion/useLiquidIndicator";
import { LiquidPill } from "./LiquidNav";

export interface SegmentedOption<V extends string> {
  value: V;
  label: ReactNode;
  /** Accessible name when `label` is an icon. */
  ariaLabel?: string;
}

/**
 * Segmented control (radiogroup, roving arrows). `bgSunken` track, liquid pill (shared with the tabs: CSS spring on transform,
 * instant under reduced motion). Used for Tarafsız/Orijinal, Özet/Metin, theme.
 */
export function Segmented<V extends string>({
  value,
  onChange,
  options,
  label,
  size = "md",
  className,
}: {
  value: V;
  onChange: (v: V) => void;
  options: readonly SegmentedOption<V>[];
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const { pillRef, haloRef } = useLiquidIndicator(hostRef);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const dir = typeof document !== "undefined" && document.dir === "rtl" ? -1 : 1;

  function onKey(e: KeyboardEvent, i: number) {
    const step =
      e.key === "ArrowRight"
        ? dir
        : e.key === "ArrowLeft"
          ? -dir
          : e.key === "ArrowDown"
            ? 1
            : e.key === "ArrowUp"
              ? -1
              : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    const opt = options[next];
    if (opt) {
      onChange(opt.value);
      refs.current[next]?.focus();
    }
  }

  return (
    <div
      ref={hostRef}
      data-pill-host=""
      role="radiogroup"
      aria-label={label}
      className={cn(
        "relative inline-flex rounded-pill bg-[color-mix(in_srgb,var(--ada-bg-sunken)_72%,transparent)] p-1 ring-1 ring-border ring-inset",
        className,
      )}
    >
      <LiquidPill pillRef={pillRef} haloRef={haloRef} />
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={o.ariaLabel}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cn(
              "relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-pill px-3.5 font-semibold transition-colors duration-[var(--ada-dur-fast)]",
              size === "md" ? "min-h-11 text-[0.875rem]" : "min-h-11 text-xs",
              selected ? "text-text-1" : "text-text-2 hover:text-text-1",
            )}
          >
            <span className="relative z-[1] inline-flex items-center gap-1.5">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
