import { CloudSun, Moon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { WidgetCard } from "@/components/ui/WidgetCard";
import { formatClock } from "@/lib/format";
import type { Overview } from "./overview";

/** "Adada şimdi": weather + next prayer from /services/overview. Renders nothing without data. */
export async function IslandNow({ overview, locale }: { overview: Overview | null; locale: string }) {
  if (!overview || (!overview.weather && !overview.prayer)) return null;
  const t = await getTranslations("Pages.home");
  const p = await getTranslations("Pages.prayer");
  const { weather, prayer } = overview;
  const next = prayer?.next;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
      {weather ? (
        <WidgetCard
          title={t("weather")}
          icon={CloudSun}
          stale={weather.stale}
          checkedAt={formatClock(weather.fetchedAt, locale)}
        >
          <p className="flex items-baseline gap-3">
            <span className="font-display text-[44px] leading-none font-semibold tabular-nums">
              {Math.round(weather.tempC)}°
            </span>
            <span className="ada-t-body text-text-2">{weather.conditionLabel}</span>
          </p>
          {weather.minC != null && weather.maxC != null ? (
            <p className="ada-t-caption mt-2 text-text-3 tabular-nums">
              {t("minMax", { min: Math.round(weather.minC), max: Math.round(weather.maxC) })}
            </p>
          ) : null}
        </WidgetCard>
      ) : null}
      {prayer && next ? (
        <WidgetCard
          title={t("prayer")}
          icon={Moon}
          stale={prayer.stale}
          checkedAt={prayer.fetchedAt ? formatClock(prayer.fetchedAt, locale) : undefined}
        >
          <p className="ada-t-body">
            {t("nextPrayer", { name: p(next.name as never), time: formatClock(next.at, locale) })}
          </p>
          <dl className="ada-t-caption mt-3 grid grid-cols-3 gap-x-3 gap-y-1.5 text-text-2 tabular-nums">
            {Object.entries(prayer.times).map(([k, v]) => (
              <div key={k} className="flex flex-col">
                <dt className="text-text-3">{p(k as never)}</dt>
                <dd className="font-semibold text-text-1">{v}</dd>
              </div>
            ))}
          </dl>
        </WidgetCard>
      ) : null}
    </div>
  );
}
