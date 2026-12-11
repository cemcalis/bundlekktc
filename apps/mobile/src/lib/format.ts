import { KKTC_TIME_ZONE, relativeTimeTr } from "@ada/shared";

/** Locale-aware relative time. Turkish uses the product's own phrasing ("az önce", "5 dk", "dün"). */
export function formatRelative(
  input: string | number | Date,
  locale: string,
  intl: string,
  now = Date.now(),
): string {
  if (locale === "tr") return relativeTimeTr(input, now);
  const t = new Date(input).getTime();
  if (Number.isNaN(t)) return "";
  const diffSec = Math.round((t - now) / 1000);
  const abs = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(intl, { numeric: "auto", style: "short" });
  if (abs < 60) return rtf.format(0, "second");
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(diffSec / 3600), "hour");
  if (abs < 7 * 86_400) return rtf.format(Math.round(diffSec / 86_400), "day");
  return new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", timeZone: KKTC_TIME_ZONE }).format(
    t,
  );
}

export function formatClock(input: string | number | Date, intl: string): string {
  return new Intl.DateTimeFormat(intl, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: KKTC_TIME_ZONE,
  }).format(new Date(input));
}

export function formatMoney(amount: number, currency: string, intl: string, digits = 2): string {
  return new Intl.NumberFormat(intl, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}

/** True when `fetchedAt` is older than `ttlMs`. Missing timestamps count as stale. */
export function isStale(
  fetchedAt: string | number | null | undefined,
  ttlMs: number,
  now = Date.now(),
): boolean {
  if (fetchedAt === null || fetchedAt === undefined) return true;
  const t = typeof fetchedAt === "number" ? fetchedAt : Date.parse(fetchedAt);
  return Number.isNaN(t) || now - t > ttlMs;
}

/** Hex colour with alpha (`#RRGGBB` + 0..1) for tinted surfaces built from token colours. */
export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h.slice(0, 6);
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, "0");
  return `#${full}${a}`;
}
