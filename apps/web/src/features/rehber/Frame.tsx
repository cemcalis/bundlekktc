import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Breadcrumbs, type Crumb } from "@/components/ui/Breadcrumbs";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { formatClock } from "@/lib/format";
import { JsonLd } from "@/lib/seo";
import { breadcrumbNode, type JsonLd as JsonLdNode } from "@/lib/seo/jsonld";
import { absoluteUrl } from "@/lib/seo/site";

export const GUIDE_PAGES = [
  { key: "weather", path: "/rehber/hava-durumu" },
  { key: "fx", path: "/rehber/doviz-altin" },
  { key: "prayer", path: "/rehber/namaz-vakitleri" },
  { key: "pharmacies", path: "/rehber/nobetci-eczane" },
  { key: "holidays", path: "/rehber/resmi-tatiller" },
  { key: "emergency", path: "/rehber/acil-numaralar" },
  { key: "outages", path: "/rehber/kesintiler-ulasim" },
] as const;
export type GuideKey = (typeof GUIDE_PAGES)[number]["key"];

/** Shared frame of every Rehber page: crumbs, h1, intro, freshness line, body, related links, JSON-LD. */
export async function GuideFrame({
  locale,
  current,
  path,
  title,
  intro,
  daily,
  fetchedAt,
  stale,
  source,
  sourceUrl,
  verifiedAt,
  jsonLd = [],
  hideRelated = false,
  children,
}: {
  locale: string;
  current: GuideKey;
  path: string;
  title: string;
  intro: string;
  /** The unique per-day sentence (also used in the meta description). */
  daily?: string;
  fetchedAt?: string;
  stale?: boolean;
  source?: string;
  sourceUrl?: string | null;
  verifiedAt?: string | null;
  jsonLd?: JsonLdNode[];
  hideRelated?: boolean;
  children: ReactNode;
}) {
  const t = await getTranslations("Rest.rehber");
  const nav = await getTranslations("Shell.nav");
  const crumbs: Crumb[] = [
    { name: nav("home"), path: "/" },
    { name: t("title"), path: "/rehber" },
    ...(path === "/rehber" ? [] : [{ name: title, path }]),
  ];
  const origin = absoluteUrl(path, locale);
  return (
    <div className="ada-container flex flex-col gap-8 py-6 md:py-10">
      <JsonLd
        nodes={[
          breadcrumbNode(crumbs, locale),
          {
            "@context": "https://schema.org",
            "@type": "WebPage",
            "@id": `${origin}#page`,
            url: origin,
            name: title,
            description: daily ?? intro,
            inLanguage: locale,
            ...(fetchedAt ? { dateModified: fetchedAt } : {}),
          },
          ...jsonLd,
        ]}
      />
      <Breadcrumbs items={crumbs} />
      <header className="flex max-w-[68ch] flex-col gap-3">
        <h1 className="ada-t-h1 text-balance">{title}</h1>
        {daily ? <p className="ada-t-body-lg text-text-1">{daily}</p> : null}
        <p className="ada-t-body text-text-2">{intro}</p>
        <p className="ada-t-caption flex flex-wrap gap-x-4 gap-y-1 text-text-3">
          {source ? (
            <span>
              {t("source")}:{" "}
              {sourceUrl ? (
                <a
                  href={sourceUrl}
                  rel="noopener nofollow"
                  target="_blank"
                  className="underline underline-offset-4"
                >
                  {source}
                </a>
              ) : (
                source
              )}
            </span>
          ) : null}
          {fetchedAt ? (
            <span className="tabular-nums">{t("updated", { time: formatClock(fetchedAt, locale) })}</span>
          ) : null}
          {verifiedAt ? (
            <span className="tabular-nums">{t("verified", { time: formatClock(verifiedAt, locale) })}</span>
          ) : null}
        </p>
        {stale ? (
          <p role="status" className="ada-t-body-sm w-fit rounded-md bg-warning-soft px-3 py-2 text-warning">
            {t("staleNote")}
          </p>
        ) : null}
      </header>
      {children}
      {hideRelated ? null : (
        <nav aria-label={t("relatedTitle")} className="flex flex-col gap-3 border-t border-border pt-6">
          <h2 className="ada-t-h3">{t("relatedTitle")}</h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {GUIDE_PAGES.filter((g) => g.key !== current).map((g) => (
              <li key={g.key}>
                <Link
                  href={g.path}
                  className="ada-press flex min-h-11 items-center justify-between gap-2 rounded-md ada-card px-4 py-2 text-text-1 hover:bg-bg-sunken"
                >
                  <span className="ada-t-label">{t(`cards.${g.key}`)}</span>
                  <ArrowRight aria-hidden className="size-4 text-text-3 rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

/** District chips that link to crawlable per-district pages. */
export function DistrictLinks({
  base,
  current,
  locale,
  label,
  districts,
}: {
  base: string;
  current: string;
  locale: string;
  label: string;
  districts: { id: string; name: string }[];
}) {
  void locale;
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {districts.map((d) => (
        <Link
          key={d.id}
          href={d.id === "lefkosa" ? base : `${base}/${d.id}`}
          aria-current={d.id === current ? "page" : undefined}
          className={cn(
            "ada-press inline-flex min-h-11 items-center rounded-pill border px-4 ada-t-label",
            d.id === current
              ? "border-brand bg-brand text-brand-contrast"
              : "border-border bg-surface text-text-1 hover:bg-bg-sunken",
          )}
        >
          {d.name}
        </Link>
      ))}
    </nav>
  );
}

export function FaqBlock({ items, title }: { items: { q: string; a: string }[]; title: string }) {
  return (
    <section aria-labelledby="faq" className="flex max-w-[68ch] flex-col gap-3">
      <h2 id="faq" className="ada-t-h3">
        {title}
      </h2>
      <dl className="flex flex-col gap-4">
        {items.map((f) => (
          <div key={f.q}>
            <dt className="ada-t-label">{f.q}</dt>
            <dd className="ada-t-body mt-1 text-text-2">{f.a}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function faqNode(items: { q: string; a: string }[]): JsonLdNode {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}
