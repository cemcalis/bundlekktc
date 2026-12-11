"use client";
import { placeName } from "@ada/shared";

import { MAIN_DISTRICTS } from "@ada/shared";
import { MapPin, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";

/** Same key the header weather chip uses, so one choice answers both. */
export const DISTRICT_KEY = "ada.weather.district";
const ASKED_KEY = "ada.district.asked";

/** First visit: one calm question, six big buttons, skippable. Remembered in this browser only (no account). */
export function DistrictAsk() {
  const t = useTranslations("Home.district");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem(DISTRICT_KEY) && !localStorage.getItem(ASKED_KEY)) setOpen(true);
    } catch {
      /* storage blocked: never nag */
    }
  }, []);
  if (!open) return null;
  const close = (id?: string) => {
    try {
      localStorage.setItem(ASKED_KEY, "1");
      if (id) localStorage.setItem(DISTRICT_KEY, id);
    } catch {
      /* ignore */
    }
    setOpen(false);
  };
  return (
    <section
      aria-labelledby="district-ask"
      className="flex flex-col gap-2 rounded-lg bg-brand-soft/60 px-3 py-3 sm:flex-row sm:items-center sm:gap-5 sm:px-4 sm:py-2.5"
    >
      <div className="flex items-center justify-between gap-3 sm:contents">
        <div className="flex items-center gap-3 sm:order-1">
          <MapPin aria-hidden className="size-5 shrink-0 text-brand-soft-text" />
          <div>
            <h2 id="district-ask" className="ada-t-label text-brand-soft-text">
              {t("title")}
            </h2>
            <p className="sr-only">{t("text")}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => close()}
          aria-label={t("skip")}
          className="ada-press ada-hit sm:order-3 inline-flex size-9 shrink-0 items-center justify-center rounded-pill text-text-2 hover:bg-bg-sunken"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <ul className="ada-no-scrollbar sm:order-2 sm:flex-1 -mx-3 flex gap-2 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:px-0">
        {MAIN_DISTRICTS.map((d) => (
          <li key={d.id} className="shrink-0">
            <Link
              href={d.id === "lefkosa" ? "/rehber/nobetci-eczane" : `/rehber/nobetci-eczane/${d.id}`}
              onClick={() => close(d.id)}
              className="ada-press ada-t-label inline-flex min-h-11 items-center rounded-pill bg-surface px-4 text-text-1 shadow-e1 hover:bg-bg-sunken"
            >
              {placeName(locale, d)}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
