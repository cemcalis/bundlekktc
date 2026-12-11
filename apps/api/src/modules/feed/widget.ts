import {
  brand,
  CATEGORY_BY_SLUG,
  CategorySchema,
  createTranslator,
  DISTRICT_IDS,
  isCategorySlug,
  REGIONS,
  resolveLocale,
} from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { sendCacheable } from "../../lib/http-cache";
import { makeEnv } from "./ctx";
import { buildStoryCards, truncateWords } from "./mapper";
import { listStories } from "./queries";
import { buildBriefing } from "./widget-briefing";
import { buildMarkets } from "./widget-markets";

/**
 * GET /v1/widget/top: the tiny payload behind home-screen / lock-screen widgets (iOS WidgetKit, Android AppWidgets,
 * Haber Merkezi notification and tile). Anonymous and shared-cacheable on purpose (a widget cannot carry a device token
 * safely and a 60 s edge cache keeps millions of 15 minute refreshes cheap). Hard budget: < 8 kB for 8 items.
 * Contract is documented in docs/WIDGETS.md; native readers decode it with tolerant parsers, so only ADD fields.
 */

const MAX_BYTES = 8 * 1024;
export const WIDGET_TTL_SECONDS = 900;

/** top = mixed (breaking, then popular); trending = fastest rising (heat/velocity); popular = most read; updates = newest;
 *  markets = USD, EUR and gram gold; briefing = newest "Günün Özeti" edition (both without stories). */
export const WIDGET_KINDS = ["top", "trending", "popular", "updates", "markets", "briefing"] as const;
export type WidgetKind = (typeof WIDGET_KINDS)[number];
const DEFAULT_N: Record<WidgetKind, number> = {
  top: 5,
  trending: 3,
  popular: 5,
  updates: 5,
  markets: 0,
  briefing: 0,
};

export const WidgetQuerySchema = z.object({
  kind: z.enum(WIDGET_KINDS).default("top"),
  /** Item count; default depends on `kind` (trending 3, others 5). */
  n: z.coerce.number().int().min(1).max(8).optional(),
  /** Explicit UI language (widgets cannot rely on Accept-Language); falls back to the header, then tr. */
  lang: z.string().max(12).optional(),
  region: z.enum(REGIONS).default("kktc"),
  district: z.enum(DISTRICT_IDS).optional(),
  topic: z
    .string()
    .regex(/^[a-z0-9-]{1,60}$/)
    .optional(),
  category: CategorySchema.optional(),
  /** 0 omits thumbnails (lock screen / inline widgets, Haber Merkezi notification). */
  img: z.enum(["0", "1"]).default("1"),
});
export type WidgetQuery = z.infer<typeof WidgetQuerySchema>;

export const WidgetItemSchema = z.object({
  id: z.string(),
  shortId: z.string(),
  /** Headline, <= 110 chars. */
  title: z.string().max(130),
  /** "Kıbrıs Postası +2" style line (lead source plus the count of other sources). */
  source: z.string().max(60),
  category: z.string(),
  categoryLabel: z.string(),
  /** ISO time of the latest update (clients render relative time themselves so it keeps ticking offline). */
  at: z.string(),
  breaking: z.boolean(),
  /** Small signed proxy image (320 px wide), or null. */
  image: z.string().nullable(),
  /** In-app deep link, e.g. ada://story/ab12cd34. */
  link: z.string(),
  /** Public web URL (fallback when the app is not installed). */
  web: z.string(),
});
export type WidgetItem = z.infer<typeof WidgetItemSchema>;

export const WidgetTopSchema = z.object({
  v: z.literal(1),
  /** Which list this is (additive field; older clients ignore it). */
  kind: z.enum(WIDGET_KINDS).default("top"),
  generatedAt: z.string(),
  /** Seconds the client should wait before asking again (WidgetKit / WorkManager refresh interval). */
  ttl: z.number().int(),
  locale: z.string(),
  brand: z.string(),
  /** Deep link that opens the full-screen Haber Merkezi in the app. */
  hub: z.string(),
  /** Deep link to "Günün Özeti" (the briefing screen); every widget shows a button for it. */
  briefing: z.string(),
  items: z.array(WidgetItemSchema).max(8),
});
export type WidgetTop = z.infer<typeof WidgetTopSchema>;

const ascii = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "");

/** Same derivation as apps/mobile/app.config.ts (`scheme`). */
export const appScheme = () => ascii(brand.name);

/** Smallest signed variant of a card image (srcset is ascending); gradient demo art is served as-is only when tiny. */
function thumbOf(img: { src: string; srcset: string | null; sensitive?: boolean } | null): string | null {
  if (!img || img.sensitive) return null;
  const first = img.srcset?.split(",")[0]?.trim().split(" ")[0];
  const url = first || img.src;
  if (url.startsWith("data:")) return null; // demo gradients: the widget draws its own category wash
  return url;
}

type Rows = ReturnType<typeof listStories>["rows"];

const plugin: FastifyPluginAsyncZod = async (app) => {
  const handler = async (req: FastifyRequest, reply: FastifyReply) => {
    const q = req.query as WidgetQuery;
    const e = makeEnv(app.ada, app.config, req, { personalize: false });
    const locale = resolveLocale(q.lang ?? req.headers["accept-language"]);
    const env = { ...e, locale, t: createTranslator(locale) };
    const origin = `https://${brand.domain}`;
    const hub = `${appScheme()}://haber-merkezi`;
    const briefing = `${appScheme()}://ozet`;
    const generatedAt = new Date(Math.floor(env.now / 60_000) * 60_000).toISOString();

    if (q.kind === "briefing") {
      const body = buildBriefing(app.ada.sqlite, {
        now: env.now,
        generatedAt,
        ttl: WIDGET_TTL_SECONDS,
        locale: env.locale,
        brand: brand.name,
        hub,
        briefing,
        scheme: appScheme(),
      });
      return sendCacheable(req, reply, JSON.stringify(body), {
        maxAge: 60,
        staleWhileRevalidate: 120,
        contentType: "application/json; charset=utf-8",
      });
    }

    if (q.kind === "markets") {
      const body = await buildMarkets(app.ada.sqlite, {
        now: env.now,
        generatedAt,
        ttl: WIDGET_TTL_SECONDS,
        locale: env.locale,
        brand: brand.name,
        hub,
        briefing,
        link: `${appScheme()}://rehber/fx`,
      });
      return sendCacheable(req, reply, JSON.stringify(body), {
        maxAge: 60,
        staleWhileRevalidate: 120,
        contentType: "application/json; charset=utf-8",
      });
    }

    const n = q.n ?? DEFAULT_N[q.kind];
    const base = { region: q.region, district: q.district, category: q.category } as const;
    const scope = q.topic ? { ...base, topicSlug: q.topic } : base;
    const picked: Rows = [];
    const seen = new Set<string>();
    const take = (rows: Rows) => {
      for (const r of rows)
        if (picked.length < n && !seen.has(r.id)) {
          picked.push(r);
          seen.add(r.id);
        }
    };
    const fill = () => {
      if (picked.length < n) take(listStories(env, scope, { limit: n + 2 }).rows);
    };
    if (q.kind === "updates") {
      take(listStories(env, scope, { limit: n }).rows);
    } else if (q.kind === "popular") {
      take(listStories(env, { ...scope, sort: "popular", windowMs: 36 * 3_600_000 }, { limit: n + 2 }).rows);
      fill();
    } else if (q.kind === "trending") {
      // heat is the rank module's velocity-weighted score (new distinct sources inside the last 90 min count extra)
      const pool = listStories(
        env,
        { ...scope, sort: "popular", windowMs: 18 * 3_600_000 },
        { limit: 24 },
      ).rows;
      take([...pool].sort((a, b) => b.heat - a.heat || (a.id < b.id ? 1 : -1)));
      fill();
    } else {
      // breaking first (max 2 so one flash never crowds the list), then popular, then latest as filler
      take(listStories(env, { ...scope, breaking: true }, { limit: 2 }).rows);
      take(listStories(env, { ...scope, sort: "popular", windowMs: 36 * 3_600_000 }, { limit: n + 2 }).rows);
      fill();
    }

    const cards = buildStoryCards(env, picked);
    const items = cards.map((c): WidgetItem => {
      const lead = c.sources[0];
      const others = c.sourceCount - 1;
      const cat = isCategorySlug(c.category) ? CATEGORY_BY_SLUG[c.category] : undefined;
      return {
        id: c.id,
        shortId: c.shortId,
        title: truncateWords(c.headline.text, 110),
        source: truncateWords(`${lead?.shortName || lead?.name || ""}${others > 0 ? ` +${others}` : ""}`, 40),
        category: c.category,
        categoryLabel: cat ? (env.locale === "tr" ? cat.tr : cat.en) : c.category,
        at: c.updatedAt,
        breaking: c.flags.breaking,
        image: q.img === "1" ? thumbOf(c.image) : null,
        link: `${appScheme()}://story/${c.shortId}`,
        web: `${origin}${c.path}`,
      };
    });

    const body: WidgetTop = WidgetTopSchema.parse({
      v: 1,
      kind: q.kind,
      // floored to the minute so the 60 s cache and ETag stay stable between refreshes
      generatedAt,
      ttl: WIDGET_TTL_SECONDS,
      locale: env.locale,
      brand: brand.name,
      hub,
      briefing,
      items,
    });
    // hard budget guard: drop thumbnails, then trailing items, rather than ever exceeding 8 kB
    let text = JSON.stringify(body);
    while (Buffer.byteLength(text) > MAX_BYTES && body.items.length > 1) {
      if (body.items.some((i) => i.image)) for (const i of body.items) i.image = null;
      else body.items.pop();
      text = JSON.stringify(body);
    }
    return sendCacheable(req, reply, text, {
      maxAge: 60,
      staleWhileRevalidate: 120,
      contentType: "application/json; charset=utf-8",
    });
  };

  const schema = {
    tags: ["widget"],
    summary:
      "Stories (kind=top|trending|popular|updates), markets or the daily briefing for home-screen widgets",
    querystring: WidgetQuerySchema,
  };
  // `/v1/widget` is the short alias; `/v1/widget/top` stays for the first widget release
  app.get("/v1/widget/top", { schema }, handler);
  app.get("/v1/widget", { schema: { ...schema, hide: true } }, handler);
};

export default plugin;
