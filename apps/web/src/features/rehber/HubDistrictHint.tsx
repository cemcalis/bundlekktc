"use client";
import { placeName } from "@ada/shared";

import { MAIN_DISTRICTS } from "@ada/shared";
import { ArrowRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";

/** The hub renders Lefkoşa (static page). Remembered a different district? Offer its pharmacies in one tap. */
export function HubDistrictHint() {
  const t = useTranslations("Rest.rehber.hub");
  const locale = useLocale();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("ada.weather.district");
      if (saved && saved !== "lefkosa" && MAIN_DISTRICTS.some((d) => d.id === saved)) setId(saved);
    } catch {
      /* storage blocked */
    }
  }, []);
  const d = MAIN_DISTRICTS.find((x) => x.id === id);
  if (!d) return null;
  return (
    <Link
      href={`/rehber/nobetci-eczane/${d.id}`}
      className="ada-press ada-t-label inline-flex min-h-12 w-fit items-center gap-2 rounded-pill bg-brand-soft px-5 text-brand-soft-text"
    >
      {t("mine", { district: placeName(locale, d) })}
      <ArrowRight aria-hidden className="size-4 rtl:-scale-x-100" />
    </Link>
  );
}
