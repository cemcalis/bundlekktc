import { describe, expect, it } from "vitest";
import { parseEcb, parseTcmb } from "../../src/modules/services/fx";
import { deriveGold, parseGoldSpot } from "../../src/modules/services/gold";
import {
  apparentTemp,
  type MetResponse,
  mapSymbol,
  parseMet,
  ttlFromExpires,
} from "../../src/modules/services/weather";
import { fx, NOW } from "./helpers";

describe("weather (MET Norway)", () => {
  const met = JSON.parse(fx("met-lefkosa.json")) as MetResponse;
  const w = parseMet(met, "lefkosa", NOW);

  it("parses current conditions", () => {
    expect(w.current.tempC).toBeCloseTo(20.1, 1);
    expect(w.current.condition).toBe("partly-cloudy");
    expect(w.current.humidityPct).toBe(42);
    expect(w.current.windKph).toBeCloseTo(13.7, 1); // 3.8 m/s
    expect(w.current.feelsLikeC).not.toBeNull();
  });
  it("builds <=48 hourly entries and 3+ daily entries starting today", () => {
    expect(w.hourly.length).toBeGreaterThan(30);
    expect(w.hourly.length).toBeLessThanOrEqual(48);
    expect(w.daily.length).toBeGreaterThanOrEqual(3);
    expect(w.daily[0]?.date).toBe("2026-11-26");
    for (const d of w.daily) expect(d.maxC).toBeGreaterThanOrEqual(d.minC);
  });
  it("maps symbol codes to icon names", () => {
    expect(mapSymbol("clearsky_night")).toBe("clear");
    expect(mapSymbol("fair_day")).toBe("clear");
    expect(mapSymbol("partlycloudy_day")).toBe("partly-cloudy");
    expect(mapSymbol("lightrainshowers_day")).toBe("drizzle");
    expect(mapSymbol("heavyrainandthunder")).toBe("thunder");
    expect(mapSymbol("rainshowers_night")).toBe("rain");
    expect(mapSymbol("lightsleet")).toBe("snow");
    expect(mapSymbol("fog")).toBe("fog");
    expect(mapSymbol("whatever")).toBe("unknown");
    expect(mapSymbol(undefined)).toBe("unknown");
  });
  it("honors Expires with clamping", () => {
    expect(ttlFromExpires(new Date(NOW + 20 * 60_000).toUTCString(), NOW)).toBe(20 * 60_000);
    expect(ttlFromExpires(new Date(NOW - 1000).toUTCString(), NOW)).toBe(5 * 60_000);
    expect(ttlFromExpires(undefined, NOW)).toBe(30 * 60_000);
    expect(ttlFromExpires(new Date(NOW + 9 * 3600_000).toUTCString(), NOW)).toBe(60 * 60_000);
  });
  it("rejects an empty payload and computes apparent temperature", () => {
    expect(() =>
      parseMet({ properties: { meta: { updated_at: "" }, timeseries: [] } }, "lefkosa", NOW),
    ).toThrow();
    expect(apparentTemp(30, 80, 1)).toBeGreaterThan(30);
    expect(apparentTemp(10, 40, 10)).toBeLessThan(10);
  });
});

describe("FX (TCMB / ECB)", () => {
  it("parses TCMB today.xml with units and bulletin", () => {
    const d = parseTcmb(fx("tcmb-today.xml"));
    expect(d.asOf).toBe("2026-11-25");
    expect(d.bulletin).toBe("2026/222");
    const usd = d.rates.find((r) => r.code === "USD");
    expect(usd?.buy).toBeCloseTo(50.5531, 4);
    expect(usd?.mid).toBeCloseTo((50.5531 + 50.6441) / 2, 4);
    const jpy = d.rates.find((r) => r.code === "JPY");
    expect(jpy?.mid).toBeLessThan(1); // quoted per 100, normalised to 1 unit
    expect(d.rates.map((r) => r.code)).toEqual(
      expect.arrayContaining(["USD", "EUR", "GBP", "CHF", "JPY", "CNY", "RUB"]),
    );
  });
  it("computes change vs the previous bulletin", () => {
    const d = parseTcmb(fx("tcmb-today.xml"), new Map([["USD", 50]]));
    expect(d.rates.find((r) => r.code === "USD")?.changePct).toBeCloseTo(1.2, 1);
  });
  it("rejects a malformed bulletin", () => {
    expect(() => parseTcmb("<x/>")).toThrow();
  });
  it("derives TRY per unit from the ECB feed", () => {
    const d = parseEcb(fx("ecb-daily.xml"));
    const eur = d.rates.find((r) => r.code === "EUR");
    expect(eur?.mid).toBeGreaterThan(30);
    expect(d.provider).toBe("ecb");
    expect(d.rates.find((r) => r.code === "USD")?.buy).toBeNull();
  });
});

describe("gold (indicative)", () => {
  it("parses spot and derives gram/coins", () => {
    const spot = parseGoldSpot(fx("gold-api-xau.json"));
    expect(spot.usdPerOz).toBeGreaterThan(1000);
    const items = deriveGold({ usdPerOz: 3110.35, updatedAt: "x" }, 50);
    const get = (k: string) => items.find((i) => i.kind === k)?.sell;
    expect(get("gram")).toBeCloseTo(5000, 1); // 3110.35 / 31.1035 * 50
    expect(get("ceyrek")).toBeCloseTo(5000 * 1.754 * 0.916, 1);
    expect(get("tam")).toBeCloseTo((get("ceyrek") ?? 0) * 4, 0);
    expect(get("ons-usd")).toBeCloseTo(3110.35, 1);
  });
  it("rejects bad payloads", () => {
    expect(() => parseGoldSpot('{"symbol":"XAU","price":0}')).toThrow();
    expect(() => parseGoldSpot("{}")).toThrow();
  });
});
