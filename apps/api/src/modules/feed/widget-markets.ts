import { z } from "zod";
import type { AdaDb } from "../../db";
import type { FxData } from "../services/fx";
import type { GoldItems } from "../services/gold";
import { SqliteSnapshotStore } from "../services/store";

/**
 * Markets mini widget payload (`GET /v1/widget/top?kind=markets`): USD, EUR and gram gold in TRY. Reads the last good
 * Rehber snapshots (kept fresh by the services scheduler) and never triggers a network refresh, so a widget poll stays
 * a cheap read. Missing data is omitted, never invented: an empty `rates` list makes the widget show its empty state.
 */
export const WidgetRateSchema = z.object({
  /** USD | EUR | XAU (gram gold). */
  code: z.enum(["USD", "EUR", "XAU"]),
  /** Short label, e.g. "Dolar", "Euro", "Gram altın". */
  label: z.string().max(24),
  /** TRY value (USD/EUR: mid rate, XAU: indicative TRY per gram). */
  value: z.number(),
  /** Change in percent versus the previous reading, or null when not known. */
  changePct: z.number().nullable(),
});
export type WidgetRate = z.infer<typeof WidgetRateSchema>;

export const WidgetMarketsSchema = z.object({
  v: z.literal(1),
  kind: z.literal("markets"),
  generatedAt: z.string(),
  ttl: z.number().int(),
  locale: z.string(),
  brand: z.string(),
  hub: z.string(),
  briefing: z.string(),
  /** Deep link to the Rehber markets page. */
  link: z.string(),
  /** True when the freshest rate is older than the service's own freshness window. */
  stale: z.boolean(),
  /** ISO time of the oldest rate shown (clients render "Güncelleme 14:05"). */
  asOf: z.string().nullable(),
  rates: z.array(WidgetRateSchema).max(3),
});
export type WidgetMarkets = z.infer<typeof WidgetMarketsSchema>;

const LABELS = {
  tr: { USD: "Dolar", EUR: "Euro", XAU: "Gram altın" },
  en: { USD: "US dollar", EUR: "Euro", XAU: "Gold, gram" },
} as const;
const STALE_AFTER_MS = 6 * 3_600_000;

export async function buildMarkets(
  sqlite: AdaDb["sqlite"],
  o: {
    now: number;
    generatedAt: string;
    ttl: number;
    locale: string;
    brand: string;
    hub: string;
    briefing: string;
    link: string;
  },
): Promise<WidgetMarkets> {
  const store = new SqliteSnapshotStore(sqlite);
  const [fx, gold] = await Promise.all([
    store.get<FxData>("fx", "all"),
    store.get<{ items: GoldItems[] }>("gold", "all"),
  ]);
  const t = o.locale === "tr" ? LABELS.tr : LABELS.en;
  const rates: WidgetRate[] = [];
  const stamps: number[] = [];
  for (const code of ["USD", "EUR"] as const) {
    const r = fx?.data.rates.find((x) => x.code === code);
    if (r && Number.isFinite(r.mid)) {
      rates.push({ code, label: t[code], value: r.mid, changePct: r.changePct });
      stamps.push(Date.parse(fx?.fetchedAt ?? ""));
    }
  }
  const gram = gold?.data.items.find((x) => x.kind === "gram");
  const gv = gram?.sell ?? gram?.buy ?? null;
  if (gram && gv !== null) {
    rates.push({ code: "XAU", label: t.XAU, value: gv, changePct: gram.changePct });
    stamps.push(Date.parse(gold?.fetchedAt ?? ""));
  }
  const valid = stamps.filter(Number.isFinite);
  const oldest = valid.length ? Math.min(...valid) : null;
  return WidgetMarketsSchema.parse({
    v: 1,
    kind: "markets",
    generatedAt: o.generatedAt,
    ttl: o.ttl,
    locale: o.locale,
    brand: o.brand,
    hub: o.hub,
    briefing: o.briefing,
    link: o.link,
    stale: oldest === null ? true : o.now - oldest > STALE_AFTER_MS,
    asOf: oldest === null ? null : new Date(oldest).toISOString(),
    rates,
  });
}
