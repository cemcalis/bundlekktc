import { MapPin, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ApiDownState, EmptyState } from "@/components/ui/States";
import { formatClock } from "@/lib/format";
import { absoluteUrl } from "@/lib/seo/site";
import { asLocale } from "../common/locale";
import { DistrictLinks, FaqBlock, faqNode, GuideFrame } from "./Frame";
import { districtLabel, GUIDE_DISTRICTS, loadPharmacies, longDate, titleCaseName } from "./loaders";

export async function pharmaciesMeta(district: string, locale: string) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber.pharmacies" });
  const res = await loadPharmacies(district, locale);
  const name = districtLabel(district, locale);
  const count = res.ok ? res.data.items.length : 0;
  const date = res.ok ? longDate(res.data.date, locale) : "";
  return {
    title: t("metaTitle", {
      district: name,
      date: res.ok ? res.data.date.split("-").reverse().join(".") : "",
    }),
    description: t("metaDesc", {
      district: name,
      date,
      summary: count > 0 ? t("summary", { district: name, count }) : t("summaryNone", { district: name }),
    }),
  };
}

export async function PharmaciesView({ district, locale }: { district: string; locale: string }) {
  const lc = asLocale(locale);
  const t = await getTranslations({ locale: lc, namespace: "Rest.rehber.pharmacies" });
  const r = await getTranslations({ locale: lc, namespace: "Rest.rehber" });
  const name = districtLabel(district, locale);
  const path = district === "lefkosa" ? "/rehber/nobetci-eczane" : `/rehber/nobetci-eczane/${district}`;
  const res = await loadPharmacies(district, locale);
  const districts = GUIDE_DISTRICTS.map((d) => ({ id: d.id, name: districtLabel(d.id, locale) }));
  if (!res.ok) {
    return (
      <GuideFrame
        locale={locale}
        current="pharmacies"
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
  const telHref = (s: string) => `tel:${s.replace(/[^\d+]/g, "")}`;
  return (
    <GuideFrame
      locale={locale}
      current="pharmacies"
      path={path}
      title={t("h1", { district: name })}
      intro={t("intro")}
      daily={`${longDate(p.date, locale)}. ${p.items.length > 0 ? t("summary", { district: name, count: p.items.length }) : t("summaryNone", { district: name })}`}
      fetchedAt={p.fetchedAt}
      verifiedAt={p.verifiedAt}
      stale={p.stale}
      source={p.source}
      sourceUrl={p.sourceUrl}
      jsonLd={[
        faqNode(faq),
        {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: t("h1", { district: name }),
          numberOfItems: p.items.length,
          itemListElement: p.items.map((x, i) => ({
            "@type": "ListItem",
            position: i + 1,
            item: {
              "@type": "Pharmacy",
              name: x.name,
              url: absoluteUrl(path, locale),
              address: { "@type": "PostalAddress", streetAddress: x.address, addressCountry: "CY" },
              ...(x.phone ? { telephone: x.phone } : {}),
            },
          })),
        },
      ]}
    >
      <DistrictLinks
        base="/rehber/nobetci-eczane"
        current={district}
        locale={locale}
        label={r("districtPick")}
        districts={districts}
      />
      {p.items.length === 0 ? (
        <EmptyState title={t("empty")} text="" />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {p.items.map((x) => (
            <li
              key={`${x.name}-${x.address}`}
              className="flex flex-col gap-2 rounded-lg ada-card p-4 shadow-e1"
            >
              <h2 className="ada-t-h3">{titleCaseName(x.name, locale)}</h2>
              <p className="ada-t-body-sm flex items-start gap-2 text-text-2">
                <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
                {x.address}
              </p>
              {x.from && x.to ? (
                <p className="ada-t-caption text-text-3 tabular-nums">
                  {t("hours")}: {formatClock(x.from, locale)} - {formatClock(x.to, locale)}
                </p>
              ) : null}
              {x.note ? <p className="ada-t-caption text-text-2">{x.note}</p> : null}
              <div className="mt-1 flex flex-wrap gap-2">
                {x.phone ? (
                  <a
                    href={telHref(x.phone)}
                    className="ada-press inline-flex min-h-11 items-center gap-2 rounded-pill bg-brand px-4 ada-t-label text-brand-contrast"
                  >
                    <Phone aria-hidden className="size-4" />
                    {x.phone}
                  </a>
                ) : null}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${x.name} ${x.address}`)}`}
                  target="_blank"
                  rel="noopener nofollow"
                  className="ada-press inline-flex min-h-11 items-center rounded-pill border border-border-strong px-4 ada-t-label text-text-1 hover:bg-bg-sunken"
                >
                  {t("map")}
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
      <FaqBlock items={faq} title={r("faq")} />
    </GuideFrame>
  );
}
