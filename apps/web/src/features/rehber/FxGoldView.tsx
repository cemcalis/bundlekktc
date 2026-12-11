import type { Fx, Gold } from "@ada/shared";
import { getTranslations } from "next-intl/server";
import { ApiDownState } from "@/components/ui/States";
import { ChangeChip } from "@/components/ui/WidgetCard";
import { asLocale } from "../common/locale";
import { GuideFrame } from "./Frame";
import { loadFx, loadGold, longDate, nf, todayIso } from "./loaders";

const PATH = "/rehber/doviz-altin";
const GOLD_KEY = {
  gram: "goldGram",
  ceyrek: "goldCeyrek",
  yarim: "goldYarim",
  tam: "goldTam",
  "ons-usd": "goldOns",
} as const;

export async function fxMeta(locale: string) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber.fx" });
  const [fx, gold] = await Promise.all([loadFx(locale), loadGold(locale)]);
  return {
    title: t("metaTitle"),
    description: t("metaDesc", {
      date: longDate(todayIso(), locale),
      summary: fx.ok ? t("summary", fxValues(fx.data, gold.ok ? gold.data : null, locale)) : "",
    }),
  };
}

function fxValues(fx: Fx | null, gold: Gold | null, locale: string) {
  const rate = (c: string) => {
    const r = fx?.rates.find((x) => x.code === c);
    return r ? nf(r.mid, locale) : "-";
  };
  const g = gold?.items.find((i) => i.kind === "gram");
  return {
    usd: rate("USD"),
    eur: rate("EUR"),
    gbp: rate("GBP"),
    gold: g?.sell ? nf(g.sell, locale, 0) : "-",
  };
}

export async function FxGoldView({ locale }: { locale: string }) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber.fx" });
  const r = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber" });
  const [fx, gold] = await Promise.all([loadFx(locale), loadGold(locale)]);
  if (!fx.ok && !gold.ok) {
    return (
      <GuideFrame locale={locale} current="fx" path={PATH} title={t("h1")} intro={t("intro")}>
        <ApiDownState title={r("noData")} text="" />
      </GuideFrame>
    );
  }
  const head = fx.ok ? fx.data : gold.ok ? gold.data : null;
  const th = "ada-t-label-sm px-4 py-2.5 text-text-3 text-end first:text-start";
  const td = "px-4 py-3 text-end tabular-nums first:text-start";
  return (
    <GuideFrame
      locale={locale}
      current="fx"
      path={PATH}
      title={t("h1")}
      intro={t("intro")}
      daily={fx.ok ? t("summary", fxValues(fx.data, gold.ok ? gold.data : null, locale)) : undefined}
      fetchedAt={head?.fetchedAt}
      stale={(fx.ok && fx.data.stale) || (gold.ok && gold.data.stale) || undefined}
      source={head?.source}
      sourceUrl={head?.sourceUrl}
    >
      {fx.ok ? (
        <section aria-labelledby="fx" className="flex flex-col gap-3">
          <h2 id="fx" className="ada-t-h3">
            {r("cards.fx").split(" ")[0]}
          </h2>
          <div className="overflow-x-auto rounded-lg ada-card">
            <table className="w-full min-w-[480px] ada-t-body">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={th}>
                    {t("currency")}
                  </th>
                  <th scope="col" className={th}>
                    {t("buy")}
                  </th>
                  <th scope="col" className={th}>
                    {t("sell")}
                  </th>
                  <th scope="col" className={th}>
                    {t("change")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {fx.data.rates.map((x) => (
                  <tr key={x.code}>
                    <th scope="row" className={`${td} ada-t-label`}>
                      {x.code}
                    </th>
                    <td className={td}>{x.buy != null ? nf(x.buy, locale) : "-"}</td>
                    <td className={td}>{x.sell != null ? nf(x.sell, locale) : nf(x.mid, locale)}</td>
                    <td className={td}>{x.changePct != null ? <ChangeChip value={x.changePct} /> : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      {gold.ok ? (
        <section aria-labelledby="gold" className="flex flex-col gap-3">
          <h2 id="gold" className="ada-t-h3">
            {t("gold")}
          </h2>
          <div className="overflow-x-auto rounded-lg ada-card">
            <table className="w-full min-w-[480px] ada-t-body">
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className={th}>
                    {t("gold")}
                  </th>
                  <th scope="col" className={th}>
                    {t("buy")}
                  </th>
                  <th scope="col" className={th}>
                    {t("sell")}
                  </th>
                  <th scope="col" className={th}>
                    {t("change")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {gold.data.items.map((x) => (
                  <tr key={x.kind}>
                    <th scope="row" className={`${td} ada-t-label`}>
                      {t(GOLD_KEY[x.kind])}
                    </th>
                    <td className={td}>
                      {x.buy != null ? nf(x.buy, locale, x.kind === "ons-usd" ? 2 : 0) : "-"}
                    </td>
                    <td className={td}>
                      {x.sell != null ? nf(x.sell, locale, x.kind === "ons-usd" ? 2 : 0) : "-"}
                    </td>
                    <td className={td}>{x.changePct != null ? <ChangeChip value={x.changePct} /> : "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="ada-t-caption text-text-3">{t("indicative")}</p>
        </section>
      ) : null}
    </GuideFrame>
  );
}
