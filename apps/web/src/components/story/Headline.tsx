"use client";

import type { Headline as HeadlineData } from "@ada/shared";
import { useLocale, useTranslations } from "next-intl";
import { createElement, useSyncExternalStore } from "react";
import { Segmented } from "@/components/ui/Segmented";
import { cn } from "@/lib/cn";
import { trContent } from "./ContentLang";

/* Shared, persisted preference: once a reader picks "Orijinal başlık", every headline follows. */
const KEY = "ada-headline-original";
const listeners = new Set<() => void>();
function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
export function setShowOriginal(v: boolean) {
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    /* private mode: keep it session-only via the listeners below */
  }
  for (const l of listeners) l();
}
export function useShowOriginal(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}

/** True when there is an alternative worth toggling to. */
export const hasAlternateHeadline = (h: HeadlineData) => h.isAi && h.text.trim() !== h.original.trim();

type Tag = "h1" | "h2" | "h3" | "p" | "span";

/**
 * Headline text. The neutral (AI) headline is the default; the original is ALWAYS one tap away:
 * `toggle="segmented"` (page header) or `toggle="link"` (small text button on cards).
 * SSR renders the default headline, so crawlers always get the neutral text.
 */
export function Headline({
  headline,
  as = "h2",
  className,
  toggle = "none",
}: {
  headline: HeadlineData;
  as?: Tag;
  className?: string;
  toggle?: "none" | "link" | "segmented";
}) {
  const t = useTranslations("action");
  const u = useTranslations("Ui.headline");
  const locale = useLocale();
  const original = useShowOriginal();
  const alt = hasAlternateHeadline(headline);
  const shown = alt && original ? headline.original : headline.text;
  const text = createElement(as, { className, ...trContent(locale) }, shown);

  if (!alt || toggle === "none") return text;
  if (toggle === "segmented") {
    return (
      <>
        {text}
        <Segmented
          size="sm"
          className="mt-3"
          label={u("toggleLabel")}
          value={original ? "original" : "neutral"}
          onChange={(v) => setShowOriginal(v === "original")}
          options={[
            { value: "neutral", label: t("neutralHeadline") },
            { value: "original", label: t("originalHeadline") },
          ]}
        />
      </>
    );
  }
  return (
    <>
      {text}
      <button
        type="button"
        onClick={() => setShowOriginal(!original)}
        aria-pressed={original}
        className={cn(
          "ada-t-caption relative z-10 mt-1.5 inline-flex min-h-6 items-center text-text-2 underline decoration-dotted underline-offset-4 hover:text-text-1",
          "after:absolute after:-inset-x-1 after:-inset-y-2.5 after:content-['']",
        )}
      >
        {original ? t("neutralHeadline") : t("originalHeadline")}
      </button>
    </>
  );
}
