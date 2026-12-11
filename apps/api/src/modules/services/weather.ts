/**
 * Weather: MET Norway Locationforecast 2.0 (compact). CC BY 4.0 + NLOD: commercial use allowed with
 * attribution. Terms: identifying User-Agent, <=4 decimals, honor Expires / If-Modified-Since.
 * Open-Meteo is NOT used in production (free tier is non-commercial); see docs/research/local-services.md.
 */
import type { Weather } from "@ada/shared";
import { KKTC_TZ } from "../../lib/time";
import { districtInfo, round4 } from "./districts";
import { assertOk, type Fetcher } from "./http";

export const MET_BASE = "https://api.met.no/weatherapi/locationforecast/2.0/compact";
export const WEATHER_ATTRIBUTION = "Hava durumu: MET Norway (CC BY 4.0)";
export const WEATHER_SOURCE_URL = "https://api.met.no/";

type Condition = Weather["current"]["condition"];

const LABELS: Record<Condition, string> = {
  clear: "Açık",
  "partly-cloudy": "Parçalı bulutlu",
  cloudy: "Bulutlu",
  fog: "Sisli",
  drizzle: "Çiseleme",
  rain: "Yağmurlu",
  thunder: "Gök gürültülü fırtına",
  snow: "Karlı",
  wind: "Rüzgarlı",
  unknown: "Bilinmiyor",
};

/** Map a MET symbol_code ("lightrainshowers_night") to our provider-neutral icon name. */
export function mapSymbol(code: string | undefined | null): Condition {
  if (!code) return "unknown";
  const c = code.replace(/_(day|night|polartwilight)$/, "");
  if (c.includes("thunder")) return "thunder";
  if (c.includes("snow") || c.includes("sleet")) return "snow";
  if (c === "lightrain" || c === "lightrainshowers") return "drizzle";
  if (c.includes("rain")) return "rain";
  if (c === "fog") return "fog";
  if (c === "clearsky" || c === "fair") return "clear";
  if (c === "partlycloudy") return "partly-cloudy";
  if (c === "cloudy") return "cloudy";
  return "unknown";
}

export const conditionLabel = (c: Condition) => LABELS[c];

interface MetEntry {
  time: string;
  data: {
    instant: { details: Record<string, number> };
    next_1_hours?: { summary: { symbol_code: string }; details: { precipitation_amount?: number } };
    next_6_hours?: { summary: { symbol_code: string }; details: { precipitation_amount?: number } };
    next_12_hours?: { summary: { symbol_code: string } };
  };
}
export interface MetResponse {
  properties: { meta: { updated_at: string }; timeseries: MetEntry[] };
}

/** Australian Bureau of Meteorology apparent temperature. */
export function apparentTemp(tC: number, rhPct: number | null, windMs: number | null): number {
  if (rhPct === null || windMs === null) return tC;
  const e = (rhPct / 100) * 6.105 * Math.exp((17.27 * tC) / (237.7 + tC));
  return tC + 0.33 * e - 0.7 * windMs - 4;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: KKTC_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: KKTC_TZ, hour: "2-digit", hourCycle: "h23" });
export const localDate = (ms: number) => dayFmt.format(new Date(ms)); // YYYY-MM-DD
const localHour = (ms: number) => Number(hourFmt.format(new Date(ms)));

export function parseMet(
  json: MetResponse,
  district: string,
  fetchedAtMs: number,
): Omit<Weather, "source" | "sourceUrl" | "fetchedAt" | "stale"> {
  const ts = json.properties.timeseries;
  if (!Array.isArray(ts) || ts.length === 0) throw new Error("MET: empty timeseries");
  const first = ts[0] as MetEntry;
  const d0 = first.data.instant.details;
  const temp = d0.air_temperature;
  if (typeof temp !== "number") throw new Error("MET: no air_temperature");
  const sym0 = first.data.next_1_hours?.summary.symbol_code ?? first.data.next_6_hours?.summary.symbol_code;
  const cond0 = mapSymbol(sym0);
  const windMs = d0.wind_speed ?? null;
  const rh = d0.relative_humidity ?? null;

  const hourly = ts
    .filter((e) => e.data.next_1_hours)
    .slice(0, 48)
    .map((e) => ({
      at: new Date(e.time).toISOString(),
      tempC: r1(e.data.instant.details.air_temperature ?? temp),
      condition: mapSymbol(e.data.next_1_hours?.summary.symbol_code),
      precipProbPct: null,
    }));

  // Daily aggregates in Europe/Nicosia local days.
  const byDay = new Map<string, { temps: number[]; sym: Map<number, string> }>();
  for (const e of ts) {
    const t = Date.parse(e.time);
    const day = localDate(t);
    const g = byDay.get(day) ?? { temps: [] as number[], sym: new Map<number, string>() };
    const v = e.data.instant.details.air_temperature;
    if (typeof v === "number") g.temps.push(v);
    const code = e.data.next_6_hours?.summary.symbol_code ?? e.data.next_12_hours?.summary.symbol_code;
    if (code) g.sym.set(localHour(t), code);
    byDay.set(day, g);
  }
  const today = localDate(fetchedAtMs);
  const daily = [...byDay.entries()]
    .filter(([day]) => day >= today)
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([, g]) => g.temps.length >= 3 || g.temps.length === byDay.get(today)?.temps.length)
    .slice(0, 7)
    .map(([day, g]) => {
      // representative symbol: the one closest to local 12:00
      const hrs = [...g.sym.keys()].sort((a, b) => Math.abs(a - 12) - Math.abs(b - 12));
      const code = hrs.length ? g.sym.get(hrs[0] as number) : undefined;
      return {
        date: day,
        minC: r1(Math.min(...g.temps)),
        maxC: r1(Math.max(...g.temps)),
        condition: mapSymbol(code),
        precipProbPct: null,
      };
    });

  return {
    district: district as Weather["district"],
    current: {
      tempC: r1(temp),
      feelsLikeC: r1(apparentTemp(temp, rh, windMs)),
      humidityPct: rh === null ? null : Math.round(rh),
      windKph: windMs === null ? null : r1(windMs * 3.6),
      condition: cond0,
      conditionLabel: conditionLabel(cond0),
    },
    hourly,
    daily,
  };
}

export interface MetFetchState {
  lastModified?: string;
}

/** Fetch + parse for one district; returns data and a TTL derived from the Expires header. */
export async function fetchWeather(
  fetcher: Fetcher,
  district: string,
  nowMs: number,
  state: MetFetchState = {},
) {
  const d = districtInfo(district);
  const url = `${MET_BASE}?lat=${round4(d.lat)}&lon=${round4(d.lon)}`;
  const r = await fetcher(url, { lastModified: state.lastModified ?? null });
  assertOk(r, "MET Norway");
  if (r.status === 304)
    return { notModified: true as const, ttlMs: ttlFromExpires(r.headers.expires, nowMs) };
  const parsed = parseMet(JSON.parse(r.text) as MetResponse, district, nowMs);
  if (r.headers["last-modified"]) state.lastModified = r.headers["last-modified"];
  return { notModified: false as const, data: parsed, ttlMs: ttlFromExpires(r.headers.expires, nowMs) };
}

/** Honor Expires, clamped to [5 min, 60 min] so a bad header cannot freeze or hammer us. */
export function ttlFromExpires(expires: string | undefined, nowMs: number): number {
  const t = expires ? Date.parse(expires) : Number.NaN;
  const ms = Number.isNaN(t) ? 30 * 60_000 : t - nowMs;
  return Math.min(60 * 60_000, Math.max(5 * 60_000, ms));
}
