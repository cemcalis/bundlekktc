import { pickName } from "@ada/shared";
import { Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ApiDownState } from "@/components/ui/States";
import { asLocale } from "../common/locale";
import { FaqBlock, faqNode, GuideFrame } from "./Frame";
import { loadEmergency } from "./loaders";

const PATH = "/rehber/acil-numaralar";

export async function emergencyMeta(locale: string) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber.emergency" });
  return { title: t("metaTitle"), description: t("metaDesc") };
}

export async function EmergencyView({ locale }: { locale: string }) {
  const lc = asLocale(locale);
  const t = await getTranslations({ locale: lc, namespace: "Rest.rehber.emergency" });
  const r = await getTranslations({ locale: lc, namespace: "Rest.rehber" });
  const res = await loadEmergency(locale);
  if (!res.ok) {
    return (
      <GuideFrame locale={locale} current="emergency" path={PATH} title={t("h1")} intro={t("intro")}>
        <ApiDownState title={r("noData")} text="" />
      </GuideFrame>
    );
  }
  const e = res.data;
  const faq = [{ q: t("faq1q"), a: t("faq1a") }];
  const newest = e.items
    .map((i) => i.verifiedAt)
    .sort()
    .at(-1);
  return (
    <GuideFrame
      locale={locale}
      current="emergency"
      path={PATH}
      title={t("h1")}
      intro={t("intro")}
      daily={t("summary")}
      fetchedAt={e.fetchedAt}
      verifiedAt={newest ? `${newest}T12:00:00Z` : undefined}
      stale={e.stale}
      source={e.source}
      sourceUrl={e.sourceUrl}
      jsonLd={[faqNode(faq)]}
    >
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {e.items.map((x) => (
          <li key={x.key} className="flex flex-col gap-1 rounded-lg ada-card p-4 shadow-e1">
            <h2 className="ada-t-label text-text-2">{pickName(locale, { tr: x.nameTr, en: x.nameEn })}</h2>
            <a
              href={`tel:${x.number.replace(/[^\d+]/g, "")}`}
              className="ada-press inline-flex min-h-11 w-fit items-center gap-2 font-display text-3xl font-semibold tabular-nums text-brand"
              aria-label={`${t("call")} ${x.number}`}
            >
              <Phone aria-hidden className="size-5" />
              {x.number}
            </a>
            {x.note ? <p className="ada-t-caption text-text-3">{x.note}</p> : null}
          </li>
        ))}
      </ul>
      <FaqBlock items={faq} title={r("faq")} />
    </GuideFrame>
  );
}
