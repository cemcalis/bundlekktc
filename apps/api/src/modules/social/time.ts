import { KKTC_TZ } from "../../lib/time";

const fmt = (opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("tr-TR", { timeZone: KKTC_TZ, ...opts });
const hm = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const ymdFmt = new Intl.DateTimeFormat("en-CA", { timeZone: KKTC_TZ });
const longDate = fmt({ day: "numeric", month: "long", year: "numeric", weekday: "long" });
const shortDate = fmt({ day: "numeric", month: "short" });

export const kktcDate = (ms: number): string => ymdFmt.format(new Date(ms));
export const kktcHm = (ms: number): string => hm.format(new Date(ms));
export const kktcLongDate = (ms: number): string => longDate.format(new Date(ms));
/** "15:07" if today (KKTC), else "26 Kas". */
export function kktcWhen(iso: string, nowMs: number): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return kktcDate(t) === kktcDate(nowMs) ? kktcHm(t) : shortDate.format(new Date(t));
}
/** KKTC wall-clock parts for a UTC ms. */
export function kktcParts(ms: number): { ymd: string; hour: number; minute: number; dow: number } {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: KKTC_TZ,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
    weekday: "short",
  }).formatToParts(new Date(ms));
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { ymd: kktcDate(ms), hour: Number(get("hour")), minute: Number(get("minute")), dow };
}
