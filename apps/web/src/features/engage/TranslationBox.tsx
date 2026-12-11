"use client";

import type { Translation } from "@ada/shared";
import { Languages } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AiLabel } from "@/components/ui/AiLabel";
import { getBrowserApi } from "@/lib/api/client";

/**
 * "AI ile çevrildi" + "Orijinalini gör": shown only for foreign-language articles when a translation exists
 * (headline and excerpt only, never the body). Renders nothing while loading/unavailable: no layout shift.
 */
export function TranslationBox({
  articleRef,
  target,
  original,
  lang,
}: {
  articleRef: string;
  target: "tr" | "en";
  original: { headline: string; excerpt: string };
  lang: string;
}) {
  const t = useTranslations("Engage");
  const [tr, setTr] = useState<Translation | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    if (lang === target) return;
    let live = true;
    getBrowserApi()
      .translation(articleRef, target)
      .then((v) => live && setTr(v))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [articleRef, target, lang]);

  if (!tr || tr.state !== "ok" || !tr.headline) return null;
  const head = showOriginal ? original.headline : tr.headline;
  const body = showOriginal ? original.excerpt : (tr.excerpt ?? "");
  return (
    <section
      aria-label={t("translated")}
      lang={showOriginal ? lang : target}
      className="flex flex-col gap-2 rounded-lg ada-card p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Languages aria-hidden className="size-4 text-text-2" />
        {showOriginal ? (
          <span className="ada-t-label-sm text-text-2">
            {t("originalLang")}: {lang.toUpperCase()}
          </span>
        ) : (
          <AiLabel label={tr.label} kind="translation" compact />
        )}
        <button
          type="button"
          onClick={() => setShowOriginal((v) => !v)}
          aria-pressed={showOriginal}
          className="ada-t-label-sm ms-auto inline-flex min-h-11 items-center text-brand underline-offset-4 hover:underline"
        >
          {showOriginal ? t("seeTranslation") : tr.originalLabel}
        </button>
      </div>
      <p className="font-display text-lg leading-snug font-semibold text-balance">{head}</p>
      {body ? <p className="ada-t-body text-text-2">{body}</p> : null}
      {!showOriginal ? <p className="ada-t-caption text-text-3">{t("translateNote")}</p> : null}
    </section>
  );
}
