"use client";

import { Moon, MoonStar, Sun, SunMoon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Segmented } from "@/components/ui/Segmented";
import { withThemeTransition } from "@/lib/motion/theme-transition";
import {
  colorSchemeFor,
  parseThemeMode,
  resolveTheme,
  serializeThemeCookie,
  THEME_MODES,
  type ThemeMode,
  themeColors,
} from "@/lib/theme";

let autoTimer: ReturnType<typeof setInterval> | undefined;

function paint(mode: ThemeMode) {
  const root = document.documentElement;
  const dark =
    resolveTheme(mode, matchMedia("(prefers-color-scheme: dark)").matches, new Date().getHours()) === "dark";
  if (mode === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", dark ? "dark" : "light");
  root.style.colorScheme = dark ? "dark" : "light";
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute("content", mode === "system" ? colorSchemeFor(mode) : dark ? "dark" : "light");
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    if (mode !== "system") {
      m.setAttribute("content", themeColors[dark ? "dark" : "light"]);
      m.removeAttribute("media");
    }
  }
}

/** Apply a mode to the document immediately (attribute, color-scheme meta, theme-color metas) and remember it. */
export function applyTheme(mode: ThemeMode) {
  paint(mode);
  clearInterval(autoTimer);
  if (mode === "auto") autoTimer = setInterval(() => paint("auto"), 60_000);
  // biome-ignore lint/suspicious/noDocumentCookie: plain cookie so the server can read it (no Cookie Store API in Safari < 18.4)
  document.cookie = serializeThemeCookie(mode);
}

const ICONS = { system: SunMoon, light: Sun, dark: Moon, auto: MoonStar } as const;

/**
 * Three-state theme control (system | light | dark), a radiogroup with arrow-key navigation.
 * `initial` comes from the server-read cookie so SSR markup matches (no flash, no mismatch).
 */
export function ThemeSwitcher({
  initial,
  variant = "auto",
  className,
}: {
  initial: ThemeMode;
  /** `auto`: icon segmented from 640 px, single cycle button below. */
  variant?: "icons" | "labels" | "auto";
  className?: string;
}) {
  const t = useTranslations("Shell.theme");
  const [mode, setMode] = useState<ThemeMode>(parseThemeMode(initial));
  const pointer = useRef<{ x: number; y: number; t: number } | null>(null);
  useEffect(() => {
    const h = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY, t: performance.now() };
    };
    document.addEventListener("pointerdown", h, { capture: true, passive: true });
    return () => document.removeEventListener("pointerdown", h, { capture: true });
  }, []);
  const choose = (m: ThemeMode) => {
    // circular reveal from the control: last pointer position, else the focused control's centre
    const p = pointer.current;
    let origin = p && performance.now() - p.t < 1500 ? { x: p.x, y: p.y } : undefined;
    if (!origin && document.activeElement instanceof HTMLElement) {
      const r = document.activeElement.getBoundingClientRect();
      origin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    withThemeTransition(() => {
      setMode(m);
      applyTheme(m);
    }, origin);
  };
  const segmented = (
    <Segmented<ThemeMode>
      label={t("label")}
      size="sm"
      className={variant === "auto" ? "hidden shrink-0 sm:inline-flex" : className}
      value={mode}
      onChange={choose}
      options={THEME_MODES.map((m) => {
        const Icon = ICONS[m];
        return {
          value: m,
          ariaLabel: t(m),
          label:
            variant === "labels" ? (
              <>
                <Icon aria-hidden className="size-4 shrink-0" />
                {t(m)}
              </>
            ) : (
              <Icon aria-hidden className="size-4 shrink-0" />
            ),
        };
      })}
    />
  );
  if (variant !== "auto") return segmented;
  const Current = ICONS[mode];
  const next = THEME_MODES[(THEME_MODES.indexOf(mode) + 1) % THEME_MODES.length] ?? "system";
  return (
    <>
      {segmented}
      <button
        type="button"
        onClick={() => choose(next)}
        aria-label={`${t("current", { mode: t(mode) })}`}
        className={`ada-press inline-flex size-11 shrink-0 items-center justify-center rounded-pill text-text-1 hover:bg-[color-mix(in_srgb,var(--ada-text-1)_7%,transparent)] sm:hidden ${className ?? ""}`}
      >
        <Current aria-hidden className="size-5" />
      </button>
    </>
  );
}
