import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { EmptyState } from "@/components/ui/States";
import { Link } from "@/i18n/navigation";
import { REVALIDATE } from "@/lib/api/cache";
import { settle } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";
import { JsonLd } from "@/lib/seo";
import { breadcrumbNode } from "@/lib/seo/jsonld";
import { absoluteUrl } from "@/lib/seo/site";
import { asLocale } from "../common/locale";
import { longDate } from "../rehber/loaders";
import { DigestPlayer } from "./DigestPlayer";

export type Edition = "morning" | "evening";
export const EDITION_SLUG = { morning: "sabah", evening: "aksam" } as const;
export const slugEdition = (s: string): Edition | null =>
  s === "sabah" ? "morning" : s === "aksam" ? "evening" : null;

export const loadDigest = (date: string, edition: Edition, locale: string) => {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Nicosia" }).format(new Date());
  return settle(
    serverApi({
      revalidate: date < today ? REVALIDATE.archivePast : 300,
      tags: [`digest:${date}:${edition}`],
      locale,
    }).digest.byDate(date, edition),
  );
};

export async function DigestPage({
  date,
  edition,
  locale,
}: {
  date: string;
  edition: Edition;
  locale: string;
}) {
  const lc = asLocale(locale);
  const t = await getTranslations({ locale: lc, namespace: "Rest.ozet" });
  const nav = await getTranslations({ locale: lc, namespace: "Shell.nav" });
  const s = await getTranslations({ locale: lc, namespace: "story" });
  const res = await loadDigest(date, edition, locale);
  const path = `/ozet/${date}/${EDITION_SLUG[edition]}`;
  const crumbs = [
    { name: nav("home"), path: "/" },
    { name: t("title"), path: "/ozet" },
    { name: `${longDate(date, locale)} · ${t(edition)}`, path },
  ];
  const other: Edition = edition === "morning" ? "evening" : "morning";
  if (!res.ok) {
    return (
      <div className="ada-container flex flex-col gap-6 py-8">
        <Breadcrumbs items={crumbs} />
        <h1 className="ada-t-h1">{t("title")}</h1>
        <EmptyState title={t("notFound")} text={t("notFoundText")} />
        <Link
          href="/"
          className="ada-t-label inline-flex min-h-11 items-center gap-2 underline underline-offset-4"
        >
          <ArrowLeft aria-hidden className="size-4 rtl:-scale-x-100" />
          {t("latest")}
        </Link>
      </div>
    );
  }
  const d = res.data;
  const url = absoluteUrl(path, locale);
  return (
    <div className="ada-container flex flex-col gap-8 py-6 md:py-10">
      <JsonLd
        nodes={[
          breadcrumbNode(crumbs, locale),
          {
            "@context": "https://schema.org",
            "@type": "WebPage",
            "@id": `${url}#page`,
            url,
            name: d.title,
            inLanguage: locale,
            datePublished: d.publishedAt,
            dateModified: d.publishedAt,
            mainEntity: {
              "@type": "ItemList",
              itemListElement: d.items.map((i, n) => ({
                "@type": "ListItem",
                position: n + 1,
                url: absoluteUrl(i.path, locale),
                name: i.headline,
              })),
            },
          },
        ]}
      />
      <Breadcrumbs items={crumbs} />
      <header className="flex max-w-[68ch] flex-col gap-2">
        <p className="ada-t-overline text-text-3">{t(edition)}</p>
        <h1 className="ada-t-h1 text-balance">{d.title}</h1>
        <p className="ada-t-body text-text-2">{longDate(date, locale)}</p>
      </header>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <section aria-labelledby="script" className="flex flex-col gap-3">
            <h2 id="script" className="ada-t-h3">
              {t("script")}
            </h2>
            {d.aiLabel ? (
              <p className="ada-t-caption w-fit rounded-pill bg-brand-soft px-3 py-1 text-brand-soft-text">
                {d.aiLabel}
              </p>
            ) : null}
            <div className="ada-t-body-lg flex max-w-[68ch] flex-col gap-4 whitespace-pre-line text-text-1">
              {d.script}
            </div>
            <p className="ada-t-caption text-text-3">{t("aiNote")}</p>
          </section>
          <section aria-labelledby="stories" className="flex flex-col gap-3">
            <h2 id="stories" className="ada-t-h3">
              {t("stories")}
            </h2>
            <ol className="flex flex-col divide-y divide-border rounded-lg ada-card">
              {d.items.map((i) => (
                <li key={i.storyShortId}>
                  <Link href={i.path} className="flex flex-col gap-1 px-4 py-3 hover:bg-bg-sunken">
                    <span className="ada-t-label">{i.headline}</span>
                    <span className="ada-t-body-sm text-text-2">{i.line}</span>
                    <span className="ada-t-caption text-text-3">
                      {s("sourceCount", { count: i.sourceCount })}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside
          aria-label={t("listen")}
          className="order-first lg:sticky lg:top-32 lg:order-none lg:self-start"
        >
          <DigestPlayer
            script={d.script}
            lang={d.locale}
            minutes={Math.max(1, Math.round(d.estimatedSeconds / 60))}
            whatsappText={d.whatsappText}
            url={url}
            id={d.id.slice(0, 32)}
          />
          <Link
            href={`/ozet/${date}/${EDITION_SLUG[other]}`}
            className="ada-t-label mt-4 inline-flex min-h-11 items-center underline underline-offset-4"
          >
            {t("other")}: {t(other)}
          </Link>
        </aside>
      </div>
    </div>
  );
}
