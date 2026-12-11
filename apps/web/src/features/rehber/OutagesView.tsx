import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ApiDownState, EmptyState } from "@/components/ui/States";
import { formatDateTime } from "@/lib/format";
import { asLocale } from "../common/locale";
import { GuideFrame } from "./Frame";
import { OUTAGE_LINKS } from "./links";
import { districtLabel, loadOutages } from "./loaders";

const PATH = "/rehber/kesintiler-ulasim";

export async function outagesMeta(locale: string) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber.outages" });
  return { title: t("metaTitle"), description: t("metaDesc") };
}

export async function OutagesView({ locale }: { locale: string }) {
  const lc = asLocale(locale);
  const t = await getTranslations({ locale: lc, namespace: "Rest.rehber.outages" });
  const r = await getTranslations({ locale: lc, namespace: "Rest.rehber" });
  const res = await loadOutages(locale);
  const o = res.ok ? res.data : null;
  return (
    <GuideFrame
      locale={locale}
      current="outages"
      path={PATH}
      title={t("h1")}
      intro={t("intro")}
      fetchedAt={o?.fetchedAt}
      stale={o?.stale}
      source={o?.source}
      sourceUrl={o?.sourceUrl}
    >
      {!res.ok ? (
        <ApiDownState title={r("noData")} text="" />
      ) : o && o.items.length === 0 ? (
        <EmptyState title={t("none")} text="" />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {o?.items.map((x) => (
            <li key={`${x.kind}-${x.area}-${x.from}`} className="flex flex-col gap-1 rounded-lg ada-card p-4">
              <p className="ada-t-overline text-text-3">
                {t(x.kind)}
                {x.district ? ` · ${districtLabel(x.district, locale)}` : ""}
              </p>
              <h2 className="ada-t-h3">{x.area}</h2>
              {x.from || x.to ? (
                <p className="ada-t-caption text-text-2 tabular-nums">
                  {x.from ? `${t("from")}: ${formatDateTime(x.from, locale)}` : ""}{" "}
                  {x.to ? `${t("to")}: ${formatDateTime(x.to, locale)}` : ""}
                </p>
              ) : null}
              {x.note ? <p className="ada-t-body-sm text-text-2">{x.note}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <section aria-labelledby="links" className="flex flex-col gap-3">
        <h2 id="links" className="ada-t-h3">
          {t("links")}
        </h2>
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {OUTAGE_LINKS.map((l) => (
            <li key={l.key}>
              <a
                href={l.href}
                target="_blank"
                rel="noopener nofollow"
                className="ada-press flex h-full flex-col gap-1 rounded-lg ada-card p-4 shadow-e1 hover:bg-bg-sunken"
              >
                <span className="ada-t-label inline-flex items-center gap-2">
                  {t(l.key)}
                  <ExternalLink aria-hidden className="size-4 text-text-3" />
                  <span className="sr-only">{r("externalLink")}</span>
                </span>
                <span className="ada-t-body-sm text-text-2">{t(l.textKey)}</span>
              </a>
            </li>
          ))}
        </ul>
        <p className="ada-t-caption text-text-3">{t("linkNote")}</p>
      </section>
    </GuideFrame>
  );
}
