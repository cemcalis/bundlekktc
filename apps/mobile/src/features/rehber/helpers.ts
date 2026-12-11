import { localeMeta } from "@ada/shared";
import type { IconName } from "@/components";

export const weatherIcon = (c: string): IconName => {
  switch (c) {
    case "clear":
      return "Sun";
    case "partly-cloudy":
      return "CloudSun";
    case "cloudy":
      return "Cloud";
    case "fog":
      return "CloudFog";
    case "drizzle":
      return "CloudDrizzle";
    case "rain":
      return "CloudRain";
    case "thunder":
      return "CloudLightning";
    case "snow":
      return "CloudSnow";
    case "wind":
      return "Wind";
    default:
      return "Cloud";
  }
};

/** Whole days from `from` to the ISO date `date` (local calendar days, never negative zero). */
export function daysUntil(date: string, from: Date = new Date()): number {
  const [y, m, d] = date.split("-").map(Number);
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  return Math.round((b - a) / 86_400_000);
}

/** "1 sa 12 dk" style countdown parts for the prayer widget. */
export function countdownParts(toIso: string, now: number = Date.now()): { h: number; m: number } {
  const ms = Math.max(0, new Date(toIso).getTime() - now);
  return { h: Math.floor(ms / 3_600_000), m: Math.floor((ms % 3_600_000) / 60_000) };
}

export const telUrl = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
export const mapsUrl = (lat: number | null, lon: number | null, query: string) =>
  lat !== null && lon !== null
    ? `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;

/** "NECLA EMIN ECZANESI" -> "Necla Emin Eczanesi" (Turkish-aware; data often arrives in capitals). */
export function titleCase(text: string, locale = "tr"): string {
  const loc = localeMeta(locale).intl;
  if (text !== text.toLocaleUpperCase(loc)) return text; // already mixed case: leave it alone
  return text
    .toLocaleLowerCase(loc)
    .replace(/(^|[\s/(-])(\p{L})/gu, (_m, pre: string, ch: string) => pre + ch.toLocaleUpperCase(loc));
}
