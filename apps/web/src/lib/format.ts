import { KKTC_TIME_ZONE, relativeTimeTr } from "@ada/shared";
import { intlTagOf } from "@/i18n/locales";

const DAY = 86_400_000;

/**
 * Relative time per locale. tr uses the shared Turkish helper (az önce, 5 dk, 2 sa, dün...);
 * other locales use Intl.RelativeTimeFormat. Pure: pass `now` for tests.
 */
export function formatRelative(iso: string, locale: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  if (locale === "tr") return relativeTimeTr(iso, now, KKTC_TIME_ZONE);
  const diff = now - t;
  const rtf = new Intl.RelativeTimeFormat(intlTagOf(locale), { numeric: "auto", style: "narrow" });
  if (diff < 60_000) return rtf.format(0, "second");
  if (diff < 3_600_000) return rtf.format(-Math.floor(diff / 60_000), "minute");
  if (diff < DAY) return rtf.format(-Math.floor(diff / 3_600_000), "hour");
  if (diff < 7 * DAY) return rtf.format(-Math.floor(diff / DAY), "day");
  return formatDate(iso, locale);
}

/** "14:32" in the KKTC zone. */
export function formatClock(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(intlTagOf(locale), {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: KKTC_TIME_ZONE,
  }).format(new Date(iso));
}

export function formatDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(intlTagOf(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: KKTC_TIME_ZONE,
  }).format(new Date(iso));
}

/** Full machine + human label for a <time title>. */
export function formatDateTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(intlTagOf(locale), {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: KKTC_TIME_ZONE,
  }).format(new Date(iso));
}

/** Host without "www." for "Devamını oku: {domain}". */
export function displayDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
