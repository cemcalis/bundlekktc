import { Languages } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { dirOf } from "@/i18n/locales";
import type { Locale } from "@/i18n/routing";

/** Story text is Turkish in every UI language: mark it so screen readers pick the Turkish voice and RTL pages keep it LTR. */
export const trContent = (locale: string) =>
  locale === "tr"
    ? {}
    : dirOf(locale) === "rtl"
      ? ({ lang: "tr", dir: "ltr", style: { textAlign: "right" } } as const) // sit on the page's start edge, next to the mirrored meta
      : ({ lang: "tr", dir: "ltr" } as const);

/** "Türkçe" tag + one calm sentence, shown on the story page only when the UI language is not Turkish. */
export async function ContentLangNote({ locale }: { locale: string }) {
  if (locale === "tr") return null;
  const t = await getTranslations({ locale: locale as Locale, namespace: "Pages.story" });
  return (
    <p className="ada-t-caption flex items-start gap-2 text-text-2">
      <Languages aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        <span lang="tr" className="ada-t-label-sm me-1.5 rounded-pill bg-bg-sunken px-2 py-0.5 text-text-1">
          {t("contentTag")}
        </span>
        {t("contentNote")}
      </span>
    </p>
  );
}
