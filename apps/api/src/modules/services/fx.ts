/**
 * FX: TCMB daily bulletin (today.xml) with ECB reference-rate fallback.
 * TCMB publishes ~15:30 Europe/Istanbul on business days; today.xml keeps the last bulletin over weekends.
 */
import { asArray, parseXml, pick, textOf } from "../../lib/xml";
import { assertOk, type Fetcher } from "./http";

export const TCMB_URL = "https://www.tcmb.gov.tr/kurlar/today.xml";
export const ECB_URL = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
export const FX_ATTRIBUTION =
  "Kurlar: T.C. Merkez Bankası (TCMB) göstergesel döviz kurları; yedek kaynak: Avrupa Merkez Bankası";
/** Currencies exposed through the shared contract enum. */
export const CORE_CODES = ["USD", "EUR", "GBP", "CHF"] as const;
export const EXTRA_CODES = [
  "JPY",
  "CNY",
  "RUB",
  "AUD",
  "CAD",
  "SAR",
  "AED",
  "KWD",
  "SEK",
  "NOK",
  "DKK",
] as const;
/** A bulletin older than this many days is flagged stale (covers weekends + one holiday). */
export const FX_MAX_BULLETIN_AGE_DAYS = 4;

export interface FxRateRow {
  code: string;
  buy: number | null;
  sell: number | null;
  mid: number;
  changePct: number | null;
}
export interface FxData {
  provider: "tcmb" | "ecb";
  /** Bulletin date YYYY-MM-DD. */
  asOf: string;
  bulletin: string | null;
  rates: FxRateRow[];
}

const num = (s: string): number | null => {
  const n = Number.parseFloat(s.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** TCMB "25.11.2026" -> "2026-11-25". */
const trDate = (s: string): string => {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(s.trim());
  if (!m) throw new Error(`TCMB: bad date "${s}"`);
  return `${m[3]}-${m[2]}-${m[1]}`;
};

export function parseTcmb(xml: string, prev?: Map<string, number>): FxData {
  const doc = parseXml(xml);
  const root = pick(doc, "Tarih_Date") as Record<string, unknown> | undefined;
  if (!root) throw new Error("TCMB: no Tarih_Date root");
  const asOf = trDate(String(root["@_Tarih"] ?? ""));
  const rates: FxRateRow[] = [];
  for (const c of asArray(root.Currency as unknown)) {
    const o = c as Record<string, unknown>;
    const code = String(o["@_Kod"] ?? o["@_CurrencyCode"] ?? "");
    const unit = num(textOf(o.Unit)) ?? 1;
    const buy = num(textOf(o.ForexBuying));
    const sell = num(textOf(o.ForexSelling));
    if (!code || buy === null || sell === null) continue; // XDR etc. may lack values
    const mid = (buy + sell) / 2 / unit;
    const p = prev?.get(code);
    rates.push({
      code,
      buy: buy / unit,
      sell: sell / unit,
      mid: round(mid, 6),
      changePct: p ? round(((mid - p) / p) * 100, 2) : null,
    });
  }
  if (!rates.some((r) => r.code === "USD")) throw new Error("TCMB: USD missing");
  return { provider: "tcmb", asOf, bulletin: String(root["@_Bulten_No"] ?? "") || null, rates };
}

export function parseEcb(xml: string): FxData {
  const m = /<Cube time=['"](\d{4}-\d{2}-\d{2})['"]>([\s\S]*?)<\/Cube>/.exec(xml);
  if (!m) throw new Error("ECB: no dated Cube");
  const per = new Map<string, number>([["EUR", 1]]);
  for (const r of (m[2] ?? "").matchAll(/currency=['"]([A-Z]{3})['"] rate=['"]([\d.]+)['"]/g))
    per.set(r[1] as string, Number(r[2]));
  const tryPerEur = per.get("TRY");
  if (!tryPerEur) throw new Error("ECB: TRY missing");
  const rates: FxRateRow[] = [];
  for (const [code, perEur] of per) {
    if (code === "TRY" || !perEur) continue;
    rates.push({ code, buy: null, sell: null, mid: round(tryPerEur / perEur, 6), changePct: null });
  }
  return { provider: "ecb", asOf: m[1] as string, bulletin: null, rates };
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
const dateParts = (iso: string) => iso.split("-") as [string, string, string];

/** Previous business-day bulletin for change %. Best effort: failures yield null change. */
export async function fetchPrevTcmb(
  fetcher: Fetcher,
  asOf: string,
): Promise<Map<string, number> | undefined> {
  const base = Date.parse(`${asOf}T12:00:00Z`);
  for (let back = 1; back <= 5; back++) {
    const d = new Date(base - back * 86_400_000);
    if ([0, 6].includes(d.getUTCDay())) continue;
    const [y, mo, da] = dateParts(d.toISOString().slice(0, 10));
    try {
      const r = await fetcher(`https://www.tcmb.gov.tr/kurlar/${y}${mo}/${da}${mo}${y}.xml`, {
        timeoutMs: 8000,
      });
      if (!r.ok) continue;
      const parsed = parseTcmb(r.text);
      return new Map(parsed.rates.map((x) => [x.code, x.mid]));
    } catch {
      /* try the previous day */
    }
  }
  return undefined;
}

export async function fetchFx(fetcher: Fetcher, nowMs: number): Promise<{ data: FxData; stale: boolean }> {
  let data: FxData;
  try {
    const r = await fetcher(TCMB_URL);
    assertOk(r, "TCMB");
    const first = parseTcmb(r.text);
    const prev = await fetchPrevTcmb(fetcher, first.asOf);
    data = parseTcmb(r.text, prev);
  } catch (primaryErr) {
    const r = await fetcher(ECB_URL).catch((e: unknown) => {
      throw new Error(`TCMB failed (${(primaryErr as Error).message}); ECB failed (${(e as Error).message})`);
    });
    assertOk(r, "ECB");
    data = parseEcb(r.text);
  }
  const ageDays = (nowMs - Date.parse(`${data.asOf}T12:00:00Z`)) / 86_400_000;
  return { data, stale: ageDays > FX_MAX_BULLETIN_AGE_DAYS };
}

export const fxSourceLabel = (d: FxData) =>
  d.provider === "tcmb"
    ? `TCMB ${d.asOf}${d.bulletin ? ` (bülten ${d.bulletin})` : ""}`
    : `ECB ${d.asOf} (yedek; alış/satış yok)`;

/** FX window in which the scheduler polls every 15 minutes: weekdays 09:00-18:00 Europe/Nicosia. */
export function inFxWorkingHours(ms: number): boolean {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Nicosia",
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const wd = p.find((x) => x.type === "weekday")?.value ?? "";
  const h = Number(p.find((x) => x.type === "hour")?.value);
  return !["Sat", "Sun"].includes(wd) && h >= 9 && h < 18;
}
