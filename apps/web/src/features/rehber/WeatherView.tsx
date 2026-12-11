import { intlTagOf } from "@/i18n/locales";
import { CloudSun, Droplets, Thermometer, Wind } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { ApiDownState } from "@/components/ui/States";
import { formatClock } from "@/lib/format";
import { asLocale } from "../common/locale";
import { DistrictLinks, GuideFrame } from "./Frame";
import { districtLabel, GUIDE_DISTRICTS, loadWeather, longDate, todayIso } from "./loaders";

const dayName = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(intlTagOf(locale), {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));

export async function weatherMeta(district: string, locale: string) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber.weather" });
  const res = await loadWeather(district, locale);
  const name = districtLabel(district, locale);
  const d0 = res.ok ? res.data.daily[0] : undefined;
  const summary =
    res.ok && d0
      ? t("summary", {
          date: longDate(todayIso(), locale),
          district: name,
          condition: res.data.current.conditionLabel.toLowerCase(),
          temp: Math.round(res.data.current.tempC),
          min: Math.round(d0.minC),
          max: Math.round(d0.maxC),
        })
      : "";
  return {
    title: t("metaTitle", { district: name }),
    description: t("metaDesc", { district: name, summary }),
  };
}

export async function WeatherView({ district, locale }: { district: string; locale: string }) {
  const t = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber.weather" });
  const r = await getTranslations({ locale: asLocale(locale), namespace: "Rest.rehber" });
  const name = districtLabel(district, locale);
  const path = district === "lefkosa" ? "/rehber/hava-durumu" : `/rehber/hava-durumu/${district}`;
  const res = await loadWeather(district, locale);
  const districts = GUIDE_DISTRICTS.map((d) => ({ id: d.id, name: districtLabel(d.id, locale) }));
  if (!res.ok) {
    return (
      <GuideFrame
        locale={locale}
        current="weather"
        path={path}
        title={t("h1", { district: name })}
        intro={t("intro")}
      >
        <ApiDownState title={r("noData")} text="" />
      </GuideFrame>
    );
  }
  const w = res.data;
  const d0 = w.daily[0];
  const daily = d0
    ? t("summary", {
        date: longDate(todayIso(), locale),
        district: name,
        condition: w.current.conditionLabel.toLowerCase(),
        temp: Math.round(w.current.tempC),
        min: Math.round(d0.minC),
        max: Math.round(d0.maxC),
      })
    : undefined;
  const stat = "flex items-center gap-2 text-text-2";
  return (
    <GuideFrame
      locale={locale}
      current="weather"
      path={path}
      title={t("h1", { district: name })}
      intro={t("intro")}
      daily={daily}
      fetchedAt={w.fetchedAt}
      stale={w.stale}
      source={w.source}
      sourceUrl={w.sourceUrl}
    >
      <DistrictLinks
        base="/rehber/hava-durumu"
        current={district}
        locale={locale}
        label={r("districtPick")}
        districts={districts}
      />
      <section
        aria-label={t("now")}
        className="grid gap-4 rounded-lg ada-card p-5 shadow-e1 md:grid-cols-[auto_1fr] md:p-6"
      >
        <div className="flex items-center gap-4">
          <CloudSun aria-hidden className="size-14 text-brand" />
          <div>
            <p className="font-display text-[64px] leading-none font-semibold tabular-nums">
              {Math.round(w.current.tempC)}°
            </p>
            <p className="ada-t-body mt-1 text-text-2">{w.current.conditionLabel}</p>
          </div>
        </div>
        <ul className="grid grid-cols-2 content-center gap-3 ada-t-body-sm sm:grid-cols-3">
          {w.current.feelsLikeC != null ? (
            <li className={stat}>
              <Thermometer aria-hidden className="size-4" />
              {t("feels")}: <b className="text-text-1 tabular-nums">{Math.round(w.current.feelsLikeC)}°</b>
            </li>
          ) : null}
          {w.current.humidityPct != null ? (
            <li className={stat}>
              <Droplets aria-hidden className="size-4" />
              {t("humidity")}:{" "}
              <b className="text-text-1 tabular-nums">%{Math.round(w.current.humidityPct)}</b>
            </li>
          ) : null}
          {w.current.windKph != null ? (
            <li className={stat}>
              <Wind aria-hidden className="size-4" />
              {t("wind")}:{" "}
              <b className="text-text-1 tabular-nums">
                {Math.round(w.current.windKph)} {t("kph")}
              </b>
            </li>
          ) : null}
        </ul>
      </section>
      <section aria-labelledby="hourly" className="flex flex-col gap-3">
        <h2 id="hourly" className="ada-t-h3">
          {t("hourly")}
        </h2>
        <ol className="ada-no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {w.hourly.slice(0, 24).map((h) => (
            <li
              key={h.at}
              className="flex w-16 shrink-0 flex-col items-center gap-1 rounded-md ada-card px-2 py-3 text-center"
            >
              <span className="ada-t-caption text-text-3 tabular-nums">{formatClock(h.at, locale)}</span>
              <span className="ada-t-label tabular-nums">{Math.round(h.tempC)}°</span>
              {h.precipProbPct != null && h.precipProbPct > 0 ? (
                <span className="ada-t-caption text-text-2 tabular-nums">%{Math.round(h.precipProbPct)}</span>
              ) : (
                <span className="ada-t-caption invisible">0</span>
              )}
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="daily" className="flex flex-col gap-3">
        <h2 id="daily" className="ada-t-h3">
          {t("daily")}
        </h2>
        <ul className="divide-y divide-border rounded-lg ada-card">
          {w.daily.map((d) => (
            <li key={d.date} className="flex items-center gap-4 px-4 py-3">
              <span className="ada-t-label w-20 shrink-0">{dayName(d.date, locale)}</span>
              <span className="ada-t-body-sm min-w-0 flex-1 truncate text-text-2">
                {d.precipProbPct != null && d.precipProbPct > 0
                  ? `${t("precip")}: %${Math.round(d.precipProbPct)}`
                  : ""}
              </span>
              <span className="ada-t-body tabular-nums text-text-3">{Math.round(d.minC)}°</span>
              <span className="ada-t-label w-10 text-end tabular-nums">{Math.round(d.maxC)}°</span>
            </li>
          ))}
        </ul>
      </section>
    </GuideFrame>
  );
}
