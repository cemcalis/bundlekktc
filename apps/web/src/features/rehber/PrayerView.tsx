import { Moon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ApiDownState } from "@/components/ui/States";
import { formatClock } from "@/lib/format";
import { asLocale } from "../common/locale";
import { DistrictLinks, FaqBlock, faqNode, GuideFrame } from "./Frame";
import { districtLabel, GUIDE_DISTRICTS, loadPrayer, longDate } from "./loaders";

const KEYS = ["imsak", "gunes", "ogle", "ikindi", "aksam", "yatsi"] as const;

export async function prayerMeta(district: string, locale: string) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber.prayer" });
  const res = await loadPrayer(district, locale);
  const name = districtLabel(district, locale);
  const times = res.ok ? res.data.times : null;
  return {
    title: t("metaTitle", { district: name }),
    description: t("metaDesc", {
      district: name,
      date: res.ok ? longDate(res.data.date, locale) : "",
      imsak: times?.imsak ?? "-",
      ogle: times?.ogle ?? "-",
      aksam: times?.aksam ?? "-",
    }),
  };
}

export async function PrayerView({ district, locale }: { district: string; locale: string }) {
  const lc = asLocale(locale);
  const t = await getTranslations({ locale: lc, namespace: "Rest.rehber.prayer" });
  const r = await getTranslations({ locale: lc, namespace: "Rest.rehber" });
  const names = await getTranslations({ locale: lc, namespace: "Pages.prayer" });
  const name = districtLabel(district, locale);
  const path = district === "lefkosa" ? "/rehber/namaz-vakitleri" : `/rehber/namaz-vakitleri/${district}`;
  const res = await loadPrayer(district, locale);
  const districts = GUIDE_DISTRICTS.map((d) => ({ id: d.id, name: districtLabel(d.id, locale) }));
  if (!res.ok) {
    return (
      <GuideFrame
        locale={locale}
        current="prayer"
        path={path}
        title={t("h1", { district: name })}
        intro={t("intro")}
      >
        <ApiDownState title={r("noData")} text="" />
      </GuideFrame>
    );
  }
  const p = res.data;
  const faq = [
    { q: t("faq1q"), a: t("faq1a") },
    { q: t("faq2q"), a: t("faq2a") },
  ];
  return (
    <GuideFrame
      locale={locale}
      current="prayer"
      path={path}
      title={t("h1", { district: name })}
      intro={t("intro")}
      daily={t("summary", { date: longDate(p.date, locale), district: name, ...p.times })}
      fetchedAt={p.fetchedAt}
      stale={p.stale}
      source={p.source}
      sourceUrl={p.sourceUrl}
      jsonLd={[faqNode(faq)]}
    >
      <DistrictLinks
        base="/rehber/namaz-vakitleri"
        current={district}
        locale={locale}
        label={r("districtPick")}
        districts={districts}
      />
      {p.next ? (
        <p className="ada-t-h3 inline-flex w-fit items-center gap-2 rounded-lg bg-brand-soft px-4 py-3 text-brand-soft-text">
          <Moon aria-hidden className="size-5" />
          {t("next", { name: names(p.next.name), time: formatClock(p.next.at, locale) })}
        </p>
      ) : null}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {KEYS.map((k) => (
          <li
            key={k}
            className={`flex flex-col gap-1 rounded-lg border p-4 ${p.next?.name === k ? "border-brand bg-brand-soft" : "border-border bg-surface"}`}
          >
            <span className="ada-t-label-sm text-text-2">{names(k)}</span>
            <span className="font-display text-3xl font-semibold tabular-nums">{p.times[k]}</span>
          </li>
        ))}
      </ul>
      <p className="ada-t-caption text-text-3">{t("method", { method: p.method })}</p>
      <FaqBlock items={faq} title={r("faq")} />
    </GuideFrame>
  );
}
