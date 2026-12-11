import type { Emergency, Fx, Gold, Holidays, Outages, Pharmacies, Prayer, Weather } from "@ada/shared";
import { type Clock, systemClock } from "../../lib/time";
import { type DistrictInfo, districtInfo, MAIN_DISTRICTS, parentDistrict } from "./districts";
import { type FetchedValue, SnapshotEngine } from "./engine";
import { CORE_CODES, ECB_URL, type FxData, fetchFx, fxSourceLabel, TCMB_URL } from "./fx";
import { deriveGold, fetchGoldSpot, GOLD_MAX_AGE_MS, GOLD_URL, type GoldItems, type GoldSpot } from "./gold";
import { defaultFetcher, type Fetcher } from "./http";
import {
  type AdminDay,
  type DutyRow,
  fetchKteb,
  KTEB_PAGE,
  type PharmacyItem,
  rowToItem,
} from "./pharmacies";
import { kktcDate, prayerForDay } from "./prayer";
import { emergencyList, HOLIDAY_YEARS, holidaysFor, LINKS } from "./static-data";
import type { SnapshotStore } from "./store";
import { fetchWeather, MET_BASE, type MetFetchState, WEATHER_SOURCE_URL } from "./weather";

export interface RehberOptions {
  store: SnapshotStore;
  fetcher?: Fetcher;
  clock?: Clock;
  log?: { warn: (o: object, m?: string) => void };
}

export type FxWide = Omit<Fx, "rates"> & {
  rates: Array<Omit<Fx["rates"][number], "code"> & { code: string }>;
};

const TTL = {
  fxMs: 15 * 60_000,
  goldMs: 10 * 60_000,
  pharmaciesMs: 6 * 3600_000,
};

export class RehberService {
  readonly engine: SnapshotEngine;
  private fetcher: Fetcher;
  private clock: Clock;
  private metState = new Map<string, MetFetchState>();

  constructor(private o: RehberOptions) {
    this.fetcher = o.fetcher ?? defaultFetcher;
    this.clock = o.clock ?? systemClock;
    this.engine = new SnapshotEngine({ store: o.store, clock: this.clock, log: o.log });
  }

  private nowIso = () => new Date(this.clock.now()).toISOString();

  // ---------- weather ----------
  private weatherFetcher(district: string) {
    return async (): Promise<FetchedValue<Omit<Weather, "stale" | "fetchedAt" | "source" | "sourceUrl">>> => {
      const state = this.metState.get(district) ?? {};
      this.metState.set(district, state);
      const r = await fetchWeather(this.fetcher, district, this.clock.now(), state);
      if (r.notModified) {
        const prev = await this.engine.peek<Omit<Weather, "stale" | "fetchedAt" | "source" | "sourceUrl">>(
          "weather",
          district,
        );
        if (!prev) throw new Error("MET 304 without a stored snapshot");
        return { data: prev.data, source: prev.source, ttlMs: r.ttlMs };
      }
      return { data: r.data, source: "MET Norway Locationforecast 2.0", ttlMs: r.ttlMs };
    };
  }
  async weather(district: string): Promise<Weather> {
    const v = await this.engine.get("weather", district, this.weatherFetcher(district));
    return {
      ...v.data,
      district: district as Weather["district"],
      source: v.source,
      sourceUrl: WEATHER_SOURCE_URL,
      fetchedAt: v.fetchedAt,
      stale: v.stale,
    };
  }
  refreshWeather = (district: string) =>
    this.engine.refresh("weather", district, this.weatherFetcher(district));

  // ---------- fx ----------
  private fxFetcher = async (): Promise<FetchedValue<FxData>> => {
    const { data, stale } = await fetchFx(this.fetcher, this.clock.now());
    return { data, source: fxSourceLabel(data), ttlMs: TTL.fxMs, stale };
  };
  async fxWide(): Promise<FxWide> {
    const v = await this.engine.get("fx", "all", this.fxFetcher);
    return {
      base: "TRY",
      source: v.source,
      sourceUrl: v.data.provider === "tcmb" ? TCMB_URL : ECB_URL,
      fetchedAt: v.fetchedAt,
      stale: v.stale,
      rates: v.data.rates.map((r) => ({
        code: r.code,
        buy: r.buy,
        sell: r.sell,
        mid: r.mid,
        changePct: r.changePct,
      })),
    };
  }
  async fx(): Promise<Fx> {
    const w = await this.fxWide();
    const core = new Set<string>(CORE_CODES);
    return { ...w, rates: w.rates.filter((r) => core.has(r.code)) as Fx["rates"] };
  }
  refreshFx = () => this.engine.refresh("fx", "all", this.fxFetcher);

  // ---------- gold ----------
  private goldFetcher = async (): Promise<
    FetchedValue<{ spot: GoldSpot; items: GoldItems[]; usdTry: number }>
  > => {
    const spot = await fetchGoldSpot(this.fetcher);
    const fx = await this.engine.get("fx", "all", this.fxFetcher);
    const usd = fx.data.rates.find((r) => r.code === "USD");
    if (!usd) throw new Error("USD/TRY unavailable for gold conversion");
    const prev = await this.engine.peek<{ spot: GoldSpot }>("gold", "all");
    const ageMs = this.clock.now() - Date.parse(spot.updatedAt);
    return {
      data: { spot, usdTry: usd.mid, items: deriveGold(spot, usd.mid, prev?.data.spot.usdPerOz) },
      source: `gold-api.com XAU/USD ${spot.updatedAt} x ${fx.source} (indicative)`,
      ttlMs: TTL.goldMs,
      stale: ageMs > GOLD_MAX_AGE_MS || fx.stale,
    };
  };
  async gold(): Promise<Gold> {
    const v = await this.engine.get("gold", "all", this.goldFetcher);
    return {
      source: v.source,
      sourceUrl: GOLD_URL,
      fetchedAt: v.fetchedAt,
      stale: v.stale,
      items: v.data.items,
    };
  }
  refreshGold = () => this.engine.refresh("gold", "all", this.goldFetcher);

  // ---------- prayer (computed) ----------
  prayer(district: string, date?: string): Prayer {
    districtInfo(district);
    const now = this.clock.now();
    return prayerForDay(district, date ?? kktcDate(now), now);
  }

  // ---------- pharmacies ----------
  private pharmFetcher = async (): Promise<FetchedValue<{ rows: DutyRow[] }>> => {
    const rows = await fetchKteb(this.fetcher);
    return { data: { rows }, source: "Kıbrıs Türk Eczacılar Birliği (kteb.org)", ttlMs: TTL.pharmaciesMs };
  };
  refreshPharmacies = () => this.engine.refresh("pharmacies", "all", this.pharmFetcher);

  /** Admin-entered replacement list for one date (admin module wires auth). */
  async setAdminPharmacies(day: AdminDay): Promise<void> {
    await this.o.store.put({
      kind: "pharmacies-admin",
      key: day.date,
      data: day,
      source: "admin",
      fetchedAt: this.nowIso(),
      validUntil: new Date(Date.parse(`${day.date}T00:00:00Z`) + 3 * 86_400_000).toISOString(),
      failures: 0,
      lastError: null,
      stale: false,
    });
  }

  async pharmacies(district: string, date?: string): Promise<Pharmacies> {
    districtInfo(district);
    const day = date ?? kktcDate(this.clock.now());
    const parent = parentDistrict(district);
    const admin = await this.o.store.get<AdminDay>("pharmacies-admin", day);
    if (admin) {
      return {
        district: district as Pharmacies["district"],
        date: day,
        source: "Admin girişi (elle doğrulandı)",
        sourceUrl: KTEB_PAGE,
        fetchedAt: admin.fetchedAt,
        stale: false,
        verifiedAt: admin.data.verifiedAt,
        items: admin.data.items.filter((p) => parentDistrict(p.district) === parent),
      };
    }
    let rows: DutyRow[] = [];
    let fetchedAt = this.nowIso();
    let stale = true;
    let source = "Kıbrıs Türk Eczacılar Birliği (kteb.org) - kaynak şu an erişilemiyor";
    let verifiedAt: string | null = null;
    try {
      const v = await this.engine.get<{ rows: DutyRow[] }>("pharmacies", "all", this.pharmFetcher);
      rows = v.data.rows;
      fetchedAt = v.fetchedAt;
      source = v.source;
      stale = v.stale;
      verifiedAt = v.fetchedAt;
    } catch {
      /* graceful degradation: empty list + link-out via sourceUrl, stale=true */
    }
    const items: PharmacyItem[] = rows.filter((r) => r.date === day && r.district === parent).map(rowToItem);
    if (rows.length > 0 && !rows.some((r) => r.date === day)) stale = true; // requested day not published yet
    return {
      district: district as Pharmacies["district"],
      date: day,
      source,
      sourceUrl: KTEB_PAGE,
      fetchedAt,
      stale,
      verifiedAt,
      items,
    };
  }

  // ---------- static ----------
  holidays(year?: number): Holidays {
    const y = year ?? Number(kktcDate(this.clock.now()).slice(0, 4));
    return holidaysFor(y, this.nowIso());
  }
  holidayYears = HOLIDAY_YEARS;
  emergency(): Emergency {
    return emergencyList(this.nowIso());
  }
  /** Outages are link-out only (designed empty state). */
  outages(): Outages {
    return {
      source: "Kıb-Tek (link-out)",
      sourceUrl: "https://www.kibtek.com/",
      fetchedAt: this.nowIso(),
      stale: false,
      items: [],
    };
  }
  links() {
    return LINKS;
  }

  // ---------- overview ----------
  async overview(district: string) {
    // Cold start must never block: each upstream gets OVERVIEW_BUDGET_MS, a slow one is reported as degraded
    // (null in the response) while its fetch keeps running and warms the cache for the next request.
    const cap = <T>(p: Promise<T>): Promise<T> => {
      p.catch(() => undefined);
      return Promise.race([
        p,
        new Promise<never>((_, rej) => {
          const t = setTimeout(() => rej(new Error("overview budget exceeded")), OVERVIEW_BUDGET_MS);
          t.unref?.();
        }),
      ]);
    };
    const [w, fx, p] = await Promise.allSettled([
      cap(this.weather(district)),
      cap(this.fx()),
      cap(this.pharmacies(district)),
    ]);
    const degraded: string[] = [];
    if (w.status === "rejected") degraded.push("weather");
    if (fx.status === "rejected") degraded.push("fx");
    if (p.status === "rejected") degraded.push("pharmacies");
    const prayer = this.prayer(district);
    const weather = w.status === "fulfilled" ? w.value : null;
    const today = weather?.daily[0];
    return {
      district: district as Weather["district"],
      generatedAt: this.nowIso(),
      degraded,
      weather: weather
        ? {
            tempC: weather.current.tempC,
            condition: weather.current.condition,
            conditionLabel: weather.current.conditionLabel,
            minC: today?.minC ?? null,
            maxC: today?.maxC ?? null,
            stale: weather.stale,
            fetchedAt: weather.fetchedAt,
          }
        : null,
      fx:
        fx.status === "fulfilled"
          ? {
              stale: fx.value.stale,
              fetchedAt: fx.value.fetchedAt,
              rates: fx.value.rates.filter((r) => ["USD", "EUR", "GBP"].includes(r.code)),
            }
          : null,
      prayer: { date: prayer.date, next: prayer.next, times: prayer.times },
      pharmacies:
        p.status === "fulfilled"
          ? { count: p.value.items.length, stale: p.value.stale, date: p.value.date }
          : null,
    };
  }
}

/** Max wait per upstream in /v1/services/overview (all three run in parallel: worst case about this long). */
export const OVERVIEW_BUDGET_MS = 1800;

export const SCHEDULED_DISTRICTS: readonly string[] = MAIN_DISTRICTS;
export type { DistrictInfo };
export { MET_BASE };
