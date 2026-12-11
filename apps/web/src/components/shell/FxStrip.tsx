import { TICKER_CODES } from "@ada/shared";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { NumberTicker } from "@/components/ui/NumberTicker";
import { StripItem, WidgetsStrip } from "@/components/ui/WidgetCard";
import { getHomeCopy } from "@/features/home/copy";
import { intlTagOf } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { REVALIDATE, tags } from "@/lib/api/cache";
import { settle } from "@/lib/api/errors";
import { serverApi } from "@/lib/api/server";
import { cn } from "@/lib/cn";
import { WeatherChip } from "./WeatherChip";

function fmt(n: number, locale: string) {
  return new Intl.NumberFormat(intlTagOf(locale), {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: n >= 1000 ? 0 : n < 1 ? 3 : 2,
  }).format(n);
}

/**
 * Widgets strip slot under the header: FX + gram gold ticker. Renders NOTHING when the API is down
 * or returns no rates (a strip full of dashes is worse than no strip).
 */
export async function FxStrip({ locale }: { locale: string }) {
  const api = serverApi({
    revalidate: REVALIDATE.rehber,
    tags: [tags.services("fx")],
    locale,
    timeoutMs: 2000,
  });
  const [fx, gold, wx] = await Promise.all([
    settle(api.services.fxAll()),
    settle(api.services.gold()),
    settle(api.services.weather({ district: "lefkosa" })),
  ]);
  const items: { key: string; label: string; value: number; change: number | null }[] = [];
  if (fx.ok) {
    const order = (c: string) => (TICKER_CODES as readonly string[]).indexOf(c);
    const rates = fx.data.rates
      .filter((x) => order(x.code) >= 0)
      .sort((a, b) => order(a.code) - order(b.code));
    for (const r of rates) {
      const v = r.mid ?? r.sell ?? r.buy;
      if (v) items.push({ key: r.code, label: r.code, value: v, change: r.changePct });
    }
  }
  if (gold.ok) {
    const g = gold.data.items.find((i) => i.kind === "gram");
    const v = g?.sell ?? g?.buy;
    if (g && v)
      items.push({
        key: "gram",
        label: getHomeCopy(locale).gram,
        value: v,
        change: g.changePct,
      });
  }
  const t = await getTranslations({ locale: locale as Locale, namespace: "Shell.widgets" });
  if (items.length === 0 && !wx.ok) {
    // Every upstream is down: one quiet line (not a strip of dashes, not a hole in the layout).
    return (
      <WidgetsStrip label={t("label")}>
        <StripItem>
          <span className="text-text-3">{getHomeCopy(locale).marketsNone}</span>
        </StripItem>
      </WidgetsStrip>
    );
  }
  return (
    <WidgetsStrip label={t("label")}>
      <StripItem>
        <WeatherChip
          locale={locale}
          initialDistrict="lefkosa"
          initial={wx.ok ? { tempC: wx.data.current.tempC, label: wx.data.current.conditionLabel } : null}
        />
      </StripItem>
      {items.map((i) => (
        <StripItem key={i.key}>
          <span className="text-text-2">{i.label}</span>
          <NumberTicker text={fmt(i.value, locale)} className="font-bold text-text-1" />
          {i.change !== null ? (
            <span
              className={cn("inline-flex items-center", i.change >= 0 ? "text-success" : "text-accent-text")}
            >
              {i.change >= 0 ? (
                <ArrowUpRight aria-hidden className="size-3.5" />
              ) : (
                <ArrowDownRight aria-hidden className="size-3.5" />
              )}
            </span>
          ) : null}
        </StripItem>
      ))}
      <StripItem className="ms-auto ps-2">
        <Link
          href="/rehber/doviz-altin"
          className="inline-flex min-h-11 items-center text-brand underline-offset-4 hover:underline"
        >
          {(await getTranslations({ locale: locale as Locale, namespace: "Shell.nav" }))("guide")}
        </Link>
      </StripItem>
    </WidgetsStrip>
  );
}
