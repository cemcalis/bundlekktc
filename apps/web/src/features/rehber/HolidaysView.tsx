import { intlTagOf } from "@/i18n/locales";
import { pickName } from "@ada/shared";
import { getTranslations } from "next-intl/server";
import { ApiDownState } from "@/components/ui/States";
import { asLocale } from "../common/locale";
import { FaqBlock, faqNode, GuideFrame } from "./Frame";
import { loadHolidays, longDate, todayIso } from "./loaders";

const PATH = "/rehber/resmi-tatiller";
const dayMs = 86_400_000;
const span = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / dayMs);

export async function holidaysMeta(locale: string) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber.holidays" });
  const res = await loadHolidays(locale);
  const year = res.ok ? res.data.year : new Date().getUTCFullYear();
  const today = todayIso();
  const next = res.ok ? res.data.items.find((h) => (h.endDate ?? h.date) >= today) : undefined;
  const nm = (h: NonNullable<typeof next>) => (pickName(locale, { tr: h.nameTr, en: h.nameEn }));
  return {
    title: t("metaTitle", { year }),
    description: t("metaDesc", {
      year,
      summary: next ? t("summary", { name: nm(next), date: longDate(next.date, locale) }) : t("summaryNone"),
    }),
  };
}

export async function HolidaysView({ locale }: { locale: string }) {
  const lc = asLocale(locale);
  const t = await getTranslations({ locale: lc, namespace: "Rest.rehber.holidays" });
  const r = await getTranslations({ locale: lc, namespace: "Rest.rehber" });
  const res = await loadHolidays(locale);
  if (!res.ok) {
    return (
      <GuideFrame
        locale={locale}
        current="holidays"
        path={PATH}
        title={t("h1", { year: new Date().getUTCFullYear() })}
        intro={t("intro")}
      >
        <ApiDownState title={r("noData")} text="" />
      </GuideFrame>
    );
  }
  const h = res.data;
  const today = todayIso();
  const name = (x: (typeof h.items)[number]) => (pickName(locale, { tr: x.nameTr, en: x.nameEn }));
  const next = h.items.find((x) => (x.endDate ?? x.date) >= today);
  const faq = [{ q: t("faq1q"), a: t("faq1a") }];
  const range = (x: (typeof h.items)[number]) =>
    x.endDate && x.endDate !== x.date
      ? `${new Intl.DateTimeFormat(intlTagOf(locale), { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${x.date}T12:00:00Z`))} - ${longDate(x.endDate, locale).replace(/^\S+,?\s*/, "")}`
      : longDate(x.date, locale);
  return (
    <GuideFrame
      locale={locale}
      current="holidays"
      path={PATH}
      title={t("h1", { year: h.year })}
      intro={t("intro")}
      daily={next ? t("summary", { name: name(next), date: longDate(next.date, locale) }) : t("summaryNone")}
      fetchedAt={h.fetchedAt}
      stale={h.stale}
      source={h.source}
      sourceUrl={h.sourceUrl}
      jsonLd={[
        faqNode(faq),
        {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: t("h1", { year: h.year }),
          itemListElement: h.items.map((x, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "Event",
              name: name(x),
              startDate: x.date,
              ...(x.endDate ? { endDate: x.endDate } : {}),
              eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
              location: { "@type": "Place", name: "KKTC" },
            },
          })),
        },
      ]}
    >
      {next ? (
        <p className="ada-t-h3 w-fit rounded-lg bg-brand-soft px-4 py-3 text-brand-soft-text">
          {t("next")}: {name(next)} ({t("daysLeft", { count: Math.max(0, span(today, next.date)) })})
        </p>
      ) : null}
      <ul className="divide-y divide-border rounded-lg ada-card">
        {h.items.map((x) => {
          const past = (x.endDate ?? x.date) < today;
          return (
            <li
              key={`${x.date}-${x.nameTr}`}
              className={`flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 ${past ? "opacity-60" : ""}`}
            >
              <time dateTime={x.date} className="ada-t-label w-full tabular-nums sm:w-56">
                {range(x)}
              </time>
              <span className="ada-t-body min-w-0 flex-1">{name(x)}</span>
              <span className="ada-t-caption rounded-pill bg-bg-sunken px-2 py-0.5 text-text-2">
                {t(`kind.${x.kind}`)}
              </span>
            </li>
          );
        })}
      </ul>
      <FaqBlock items={faq} title={r("faq")} />
    </GuideFrame>
  );
}
