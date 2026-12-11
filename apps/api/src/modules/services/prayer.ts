/**
 * Prayer times computed locally with `adhan` using the Diyanet (Turkey) method per district coordinates.
 * Validated against Diyanet's published KKTC tables for all six districts: |delta| <= 1 minute for every
 * prayer on every day of 2026-11 (see docs/research/local-services.md section 3).
 */
import type { Prayer } from "@ada/shared";
import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from "adhan";
import { KKTC_TZ } from "../../lib/time";
import { zonedToUtcMs } from "../../lib/xml";
import { districtInfo } from "./districts";

export const PRAYER_METHOD = "diyanet-turkey (adhan, district coordinates; +-1 min vs Diyanet KKTC tables)";
export const PRAYER_ATTRIBUTION = "Namaz vakitleri: Diyanet (Türkiye) yöntemiyle hesaplanmıştır";
export const PRAYER_SOURCE_URL = "https://namazvakitleri.diyanet.gov.tr/";

const NAMES = ["imsak", "gunes", "ogle", "ikindi", "aksam", "yatsi"] as const;
type PrayerName = (typeof NAMES)[number];
const KEY: Record<PrayerName, "fajr" | "sunrise" | "dhuhr" | "asr" | "maghrib" | "isha"> = {
  imsak: "fajr",
  gunes: "sunrise",
  ogle: "dhuhr",
  ikindi: "asr",
  aksam: "maghrib",
  yatsi: "isha",
};

const hm = new Intl.DateTimeFormat("en-GB", {
  timeZone: KKTC_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const ymd = new Intl.DateTimeFormat("en-CA", {
  timeZone: KKTC_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const kktcDate = (ms: number) => ymd.format(new Date(ms));

function compute(districtId: string, date: string): Record<PrayerName, Date> {
  const d = districtInfo(districtId);
  const p = CalculationMethod.Turkey();
  p.madhab = Madhab.Shafi;
  const [y, m, day] = date.split("-").map(Number) as [number, number, number];
  // noon UTC of the calendar day: adhan uses the date's Y/M/D components.
  const t = new PrayerTimes(new Coordinates(d.lat, d.lon), new Date(Date.UTC(y, m - 1, day, 12)), p);
  return Object.fromEntries(NAMES.map((n) => [n, t[KEY[n]]])) as Record<PrayerName, Date>;
}

export function prayerForDay(districtId: string, date: string, nowMs: number): Prayer {
  const times = compute(districtId, date);
  const next = (() => {
    for (const n of NAMES) if (times[n].getTime() > nowMs) return { name: n, at: times[n].toISOString() };
    // after yatsi: tomorrow's imsak
    const nd = new Date(zonedToUtcMs(...ymdParts(date), 12, 0, 0, 0, KKTC_TZ) + 86_400_000);
    const tomorrow = compute(districtId, kktcDate(nd.getTime()));
    return { name: "imsak" as const, at: tomorrow.imsak.toISOString() };
  })();
  return {
    district: districtId as Prayer["district"],
    date,
    source: "adhan",
    sourceUrl: PRAYER_SOURCE_URL,
    fetchedAt: new Date(nowMs).toISOString(),
    stale: false,
    method: PRAYER_METHOD,
    times: Object.fromEntries(NAMES.map((n) => [n, hm.format(times[n])])) as Prayer["times"],
    next: date === kktcDate(nowMs) ? next : null,
  };
}

function ymdParts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return [y, m - 1, d];
}
