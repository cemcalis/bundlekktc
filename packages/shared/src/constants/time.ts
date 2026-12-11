/**
 * KKTC civil time zone (single source of truth).
 *
 * Verdict (verified 2026-11-26): KKTC follows EET/EEST like the rest of Cyprus: UTC+2 in winter,
 * UTC+3 in summer (last Sunday of March to last Sunday of October, 01:00 UTC). Evidence:
 *  - tzdata on this machine: Asia/Famagusta and Europe/Nicosia both give +0200 EET (Jan) / +0300 EEST (Jul);
 *    Europe/Istanbul is a fixed +03, so it is NOT the KKTC zone.
 *  - Live check: tak.gov.ct.tr headline stamped 13:18 local at 11:24 UTC on 2026-11-26 (= UTC+2).
 *  - timeanddate.com / Diken: KKTC kept permanent UTC+3 from Sep 2016, returned to EET/EEST on 2017-10-29.
 * The two tz database zones differ only for 2016-09 .. 2017-10, irrelevant for 2026 data.
 * If KKTC changes its rule again, change this constant and `KKTC_UTC_OFFSET_RULE` only.
 */
export const KKTC_TIME_ZONE = "Europe/Nicosia" as const;

export const KKTC_UTC_OFFSET_RULE = {
  winter: "+02:00",
  summer: "+03:00",
  dstStarts: "last Sunday of March, 01:00 UTC",
  dstEnds: "last Sunday of October, 01:00 UTC",
} as const;

/** UTC offset in minutes of the KKTC zone at the given instant (Intl based, no tz tables bundled). */
export function kktcUtcOffsetMinutes(at: Date | string | number = Date.now()): number {
  const d = new Date(at);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: KKTC_TIME_ZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/**
 * Convert a zone-less local KKTC wall-clock time (as scraped by html adapters, e.g. TAK
 * "26.11.2026 - 13:18:48") to a UTC ISO string. Handles DST by re-checking the offset once.
 */
export function kktcLocalToUtcIso(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): string {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  let off = kktcUtcOffsetMinutes(guess - 2 * 3_600_000);
  let utc = guess - off * 60_000;
  off = kktcUtcOffsetMinutes(utc);
  utc = guess - off * 60_000;
  return new Date(utc).toISOString();
}
