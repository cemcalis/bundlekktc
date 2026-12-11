"use client";

import { MAIN_DISTRICTS } from "@ada/shared";
import { CloudSun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { getBrowserApi } from "@/lib/api/client";

const KEY = "ada.weather.district";
type Cur = { tempC: number; label: string };

/**
 * Header weather chip with a city selector (Bundle parity). Server-rendered with the default district so the
 * strip never shifts; the chosen district is remembered per browser (localStorage, optional).
 */
export function WeatherChip({
  locale,
  initialDistrict,
  initial,
}: {
  locale: string;
  initialDistrict: string;
  initial: Cur | null;
}) {
  const t = useTranslations("Shell.widgets");
  const [district, setDistrict] = useState(initialDistrict);
  const [cur, setCur] = useState<Cur | null>(initial);

  const load = useCallback(
    (id: string) =>
      getBrowserApi()
        .services.weather({ district: id })
        .then((w) => setCur({ tempC: w.current.tempC, label: w.current.conditionLabel }))
        .catch(() => {}),
    [],
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved && saved !== initialDistrict && MAIN_DISTRICTS.some((d) => d.id === saved)) {
        setDistrict(saved);
        void load(saved);
      }
    } catch {
      /* storage blocked: keep the default */
    }
  }, [initialDistrict, load]);

  return (
    <span className="inline-flex items-center gap-1.5">
      <CloudSun aria-hidden className="size-4 text-text-2" />
      {cur ? (
        <span className="font-bold text-text-1" title={cur.label}>
          {Math.round(cur.tempC)}°
        </span>
      ) : null}
      <label className="sr-only" htmlFor="ada-weather-city">
        {t("city")}
      </label>
      <select
        id="ada-weather-city"
        value={district}
        onChange={(e) => {
          setDistrict(e.target.value);
          try {
            localStorage.setItem(KEY, e.target.value);
          } catch {
            /* ignore */
          }
          void load(e.target.value);
        }}
        className="min-h-11 max-w-[7.5rem] cursor-pointer truncate rounded-pill border border-border bg-transparent ps-2 pe-1 text-text-2 hover:text-text-1"
      >
        {MAIN_DISTRICTS.map((d) => (
          <option key={d.id} value={d.id}>
            {locale === "tr" ? d.tr : d.en}
          </option>
        ))}
      </select>
    </span>
  );
}
