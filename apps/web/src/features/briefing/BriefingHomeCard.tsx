import { Headphones, Play } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { asLocale } from "../common/locale";
import { loadBriefing } from "./load";

/** Home entry for "Günün Özeti". Renders nothing until a briefing exists (never an empty or dead card). */
export async function BriefingHomeCard({ locale }: { locale: string }) {
  const res = await loadBriefing(locale);
  if (!res.ok) return null;
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Briefing" });
  const b = res.data;
  const minutes = Math.max(1, Math.round(b.estimatedSeconds / 60));
  const sub = t("cardSub", { count: b.items.length, minutes });
  return (
    <Link
      href="/gunun-ozeti"
      className="ada-press flex items-center gap-4 rounded-lg bg-brand p-4 text-brand-contrast shadow-e2 hover:bg-brand-hover"
    >
      <span aria-hidden className="relative inline-flex size-12 shrink-0 items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-brand-contrast opacity-15" />
        <Headphones className="relative size-6" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="ada-t-card-title">{t("title")}</span>
        <span className="ada-t-body-sm line-clamp-1">{b.items[0]?.headline ?? sub}</span>
        <span className="ada-t-caption opacity-85">{sub}</span>
      </span>
      <span className="ada-t-label-sm inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-pill bg-brand-contrast px-4 text-brand">
        <Play aria-hidden className="size-3.5" fill="currentColor" />
        {t("listen")}
      </span>
    </Link>
  );
}
