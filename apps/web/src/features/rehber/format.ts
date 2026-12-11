import { intlTagOf } from "@/i18n/locales";
import { placeName } from "@ada/shared";
import { findDistrict, KKTC_TIME_ZONE } from "@ada/shared";

export const districtLabel = (id: string, locale: string): string => {
  const d = findDistrict(id);
  return d ? (placeName(locale, d)) : id;
};
export const isDistrict = (id: string) => !!findDistrict(id);

/** Today as YYYY-MM-DD in the KKTC zone. */
export function todayIso(now = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: KKTC_TIME_ZONE }).format(new Date(now));
}

/** "27 Kasım 2026 Cuma" for the daily intro sentence (unique per day). */
export function longDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(intlTagOf(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(`${iso}T12:00:00Z`));
}

export const nf = (n: number, locale: string, digits = 2) =>
  new Intl.NumberFormat(intlTagOf(locale), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);

/** Source data often arrives in ALL CAPS ("NECLA EMİN ECZANESİ"): title-case it (locale aware, keeps mixed-case names as they are). */
export function titleCaseName(name: string, locale = "tr"): string {
  const lang = locale === "tr" ? "tr" : "en";
  if (name !== name.toLocaleUpperCase(lang)) return name;
  return name
    .toLocaleLowerCase(lang)
    .replace(/(^|[\s\-/(])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toLocaleUpperCase(lang));
}
