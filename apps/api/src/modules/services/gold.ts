/**
 * Gold (indicative): spot XAU/USD from gold-api.com (ToS section 9: commercial use permitted)
 * converted with the TCMB USD/TRY mid. No dealer spread, so labelled indicative everywhere.
 */
import { assertOk, type Fetcher } from "./http";

export const GOLD_URL = "https://api.gold-api.com/price/XAU";
export const GOLD_ATTRIBUTION =
  "Altın: spot XAU/USD (gold-api.com) x TCMB USD/TRY; gösterge niteliğindedir, kuyumcu alış/satış fiyatı değildir";
export const TROY_OZ_G = 31.1035;
/** Çeyrek/yarım/tam: Ottoman-standard 22k (0.916) coin weights. */
export const COIN_G = { ceyrek: 1.754, yarim: 3.508, tam: 7.016 } as const;
export const COIN_FINENESS = 0.916;
/** Spot older than this is flagged stale. */
export const GOLD_MAX_AGE_MS = 6 * 3600_000;

export interface GoldSpot {
  usdPerOz: number;
  updatedAt: string;
}
export function parseGoldSpot(text: string): GoldSpot {
  const j = JSON.parse(text) as { price?: number; updatedAt?: string; symbol?: string };
  if (j.symbol !== "XAU" || typeof j.price !== "number" || !(j.price > 0))
    throw new Error("gold-api: bad payload");
  return { usdPerOz: j.price, updatedAt: j.updatedAt ?? new Date().toISOString() };
}
export async function fetchGoldSpot(fetcher: Fetcher): Promise<GoldSpot> {
  const r = await fetcher(GOLD_URL, { timeoutMs: 8000 });
  assertOk(r, "gold-api");
  return parseGoldSpot(r.text);
}

export interface GoldItems {
  kind: "gram" | "ceyrek" | "yarim" | "tam" | "ons-usd";
  buy: number | null;
  sell: number | null;
  changePct: number | null;
}
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Derive TRY values; the single indicative price is published as `sell` (buy stays null: no spread known). */
export function deriveGold(spot: GoldSpot, usdTry: number, prevUsdPerOz?: number): GoldItems[] {
  const gramTry = (spot.usdPerOz / TROY_OZ_G) * usdTry;
  const ch = prevUsdPerOz ? r2(((spot.usdPerOz - prevUsdPerOz) / prevUsdPerOz) * 100) : null;
  const coin = (g: number) => r2(gramTry * g * COIN_FINENESS);
  return [
    { kind: "gram", buy: null, sell: r2(gramTry), changePct: ch },
    { kind: "ceyrek", buy: null, sell: coin(COIN_G.ceyrek), changePct: ch },
    { kind: "yarim", buy: null, sell: coin(COIN_G.yarim), changePct: ch },
    { kind: "tam", buy: null, sell: coin(COIN_G.tam), changePct: ch },
    { kind: "ons-usd", buy: null, sell: r2(spot.usdPerOz), changePct: ch },
  ];
}
