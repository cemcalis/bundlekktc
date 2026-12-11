"use client";

import { LANGUAGE_HINT, localeMeta, suggestLocale } from "@ada/shared";
import { Languages, X } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "@/i18n/navigation";

export const LANG_HINT_KEY = "ada-lang-hint";

/**
 * Calm, dismissible suggestion for visitors whose browser language is supported but who landed on the default page.
 * Never redirects. Shown once (dismiss or choice is remembered), written in the suggested language, after idle so it
 * cannot affect LCP; fixed position, so CLS stays 0.
 */
export function LanguageHint() {
  const current = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [target, setTarget] = useState<ReturnType<typeof suggestLocale>>(null);

  useEffect(() => {
    if (current !== "tr") return;
    try {
      if (localStorage.getItem(LANG_HINT_KEY)) return;
      const pick = suggestLocale(navigator.languages?.length ? navigator.languages : [navigator.language], current);
      if (!pick) return;
      const id = window.setTimeout(() => setTarget(pick), 2500);
      return () => window.clearTimeout(id);
    } catch {
      return;
    }
  }, [current]);

  if (!target) return null;
  const copy = LANGUAGE_HINT[target];
  const meta = localeMeta(target);
  const close = () => {
    try {
      localStorage.setItem(LANG_HINT_KEY, "1");
    } catch {}
    setTarget(null);
  };
  return (
    <section
      aria-label={copy.ask}
      lang={target}
      dir={meta.dir}
      className="ada-glass-panel fixed inset-x-3 z-[var(--ada-z-dropdown)] mx-auto flex max-w-md items-center gap-3 rounded-lg p-3 sm:inset-x-auto sm:end-4"
      style={{ bottom: "calc(var(--ada-tabbar-h, 0px) + 0.75rem)" }}
    >
      <Languages aria-hidden className="size-5 shrink-0 text-brand" />
      <p className="ada-t-body-sm min-w-0 flex-1 text-text-1">
        {copy.ask}
        {meta.complete ? null : <span className="ada-t-caption block text-text-3">{copy.ai}</span>}
      </p>
      <button
        type="button"
        className="ada-press inline-flex h-11 shrink-0 items-center rounded-pill bg-brand px-4 text-sm font-semibold text-brand-contrast"
        onClick={() => {
          close();
          router.replace(pathname + (typeof window === "undefined" ? "" : window.location.search), { locale: target as never });
        }}
      >
        {copy.yes}
      </button>
      <button
        type="button"
        aria-label={copy.no}
        className="ada-press inline-flex size-11 shrink-0 items-center justify-center rounded-pill text-text-2 hover:bg-bg-sunken"
        onClick={close}
      >
        <X aria-hidden className="size-4" />
      </button>
    </section>
  );
}
