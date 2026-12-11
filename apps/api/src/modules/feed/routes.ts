import {
  ArchiveParamsSchema,
  ArticleDetailSchema,
  type ArticleListing,
  ArticleListingSchema,
  archivePath,
  brand,
  CATEGORIES,
  CATEGORY_BY_SLUG,
  ConfigResponseSchema,
  DISTRICT_IDS,
  DISTRICTS,
  districtPath,
  FeedScopeQuerySchema,
  HomeFeedSchema,
  HomeQuerySchema,
  isCategorySlug,
  kktcLocalToUtcIso,
  LIMITS,
  type ListingMeta,
  LOCALES,
  PageQuerySchema,
  PSEUDO_VIEWS,
  PublicSourceSchema,
  REGION_LABELS,
  REGIONS,
  SourceListSchema,
  StoryDetailSchema,
  type StoryListing,
  StoryListingSchema,
  sourcePath,
  TOPIC_SEEDS,
  TopicListSchema,
  topicPath,
  UTM,
} from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { type CacheControlOpts, sendCacheable } from "../../lib/http-cache";
import { systemClock } from "../../lib/time";
import { ensureStoryAi } from "../ai/service";
import { electionBannerOf, type FeedEnv, fail, makeEnv } from "./ctx";
import { type Cursor, decodeCursor, encodeCursor } from "./cursor";
import {
  buildArticleDetail,
  buildStoryDetail,
  findArticle,
  findStory,
  relatedStories,
  seoFor,
} from "./detail";
import { forYouPage } from "./foryou";
import { buildHome } from "./home";
import {
  ARTICLE_LIST_SQL,
  type ArticleListRow,
  buildArticleCards,
  buildStoryCards,
  publicSource,
  SOURCE_SELECT,
  type SourceRow,
  since7,
} from "./mapper";
import { followReasons, type ListScope, listStories } from "./queries";

const PUBLIC: CacheControlOpts = { maxAge: 30, staleWhileRevalidate: 120 };
const PRIVATE: CacheControlOpts = { scope: "private", maxAge: 15, staleWhileRevalidate: 60 };
const DETAIL: CacheControlOpts = { maxAge: 60, staleWhileRevalidate: 300 };

interface Entry {
  text: string;
  expires: number;
}

const plugin: FastifyPluginAsyncZod = async (app) => {
  const cache = new Map<string, Entry>();
  const ttlMs = app.config.NODE_ENV === "test" ? 0 : 10_000;

  app.addHook("onSend", async (req, reply) => {
    if (req.method === "GET" && req.url.startsWith("/v1/"))
      reply.header("vary", "Accept-Encoding, Accept-Language, Authorization");
  });

  const env = (req: FastifyRequest) => makeEnv(app.ada, app.config, req);

  /** Detail loaders ask the AI module for the (cached, gated) summary on demand; never throws, never waits long. */
  const warmStoryAi = async (storyId: string) => {
    if (app.config.NODE_ENV === "test") return;
    try {
      const deps = { db: app.ada, config: app.config, clock: systemClock, log: app.log };
      await Promise.race([
        ensureStoryAi(deps, storyId, { onDemand: true }),
        new Promise((r) => setTimeout(r, 3000).unref?.()),
      ]);
    } catch (err) {
      app.log.warn({ err: String(err) }, "on-demand story AI failed");
    }
  };

  /** Validate with the contract schema, then send with ETag/Cache-Control. Anonymous responses are memoized 10 s. */
  function respond<T>(
    req: FastifyRequest,
    reply: FastifyReply,
    e: FeedEnv,
    schema: z.ZodType<T>,
    build: () => unknown,
    cc: CacheControlOpts = PUBLIC,
    memoMs: number = ttlMs,
  ) {
    const personal = e.profile !== null;
    const key = `${req.url}|${e.locale}`;
    if (!personal && memoMs > 0) {
      const hit = cache.get(key);
      if (hit && hit.expires > Date.now())
        return sendCacheable(req, reply, hit.text, { ...cc, contentType: "application/json; charset=utf-8" });
    }
    const out = schema.parse(build());
    const text = JSON.stringify(out);
    if (!personal && memoMs > 0) {
      if (cache.size > 500) cache.clear();
      cache.set(key, { text, expires: Date.now() + memoMs });
    }
    return sendCacheable(req, reply, text, {
      ...(personal ? PRIVATE : cc),
      contentType: "application/json; charset=utf-8",
    });
  }

  const regionLabel = (e: FeedEnv, r: string) =>
    REGION_LABELS[r as keyof typeof REGION_LABELS]?.[e.locale === "tr" ? "tr" : "en"] ?? r;
  const catLabel = (e: FeedEnv, slug: string) => {
    const c = isCategorySlug(slug) ? CATEGORY_BY_SLUG[slug] : undefined;
    return c ? (e.locale === "tr" ? c.tr : c.en) : slug;
  };
  const metaFor = (
    e: FeedEnv,
    kind: ListingMeta["kind"],
    slug: string,
    title: string,
    description: string,
    path: string,
    noindex = false,
  ): ListingMeta => ({
    kind,
    slug,
    title,
    description,
    path,
    total: null,
    seo: seoFor(e, { title, description, path, indexable: !noindex }),
  });
  const desc = (e: FeedEnv, label: string) =>
    e.locale === "tr"
      ? `${label} ile ilgili son haberler ve gelişmeler, birden çok kaynaktan.`
      : `Latest ${label} news and developments from multiple sources.`;

  function storyListing(
    req: FastifyRequest,
    reply: FastifyReply,
    e: FeedEnv,
    scope: ListScope,
    page: { cursor?: string; limit: number },
    meta: ListingMeta,
  ) {
    const res = listStories(e, scope, page);
    if (res.badCursor) return fail(reply, 400, "bad_request", "Invalid cursor");
    return respond(
      req,
      reply,
      e,
      StoryListingSchema,
      () =>
        ({
          items: buildStoryCards(e, res.rows, { reasons: followReasons(e, res.rows) }),
          nextCursor: res.nextCursor,
          meta,
        }) satisfies StoryListing,
    );
  }

  // ---- config ------------------------------------------------------------------------------------------------
  app.get("/v1/config", { schema: { tags: ["feed"], summary: "Client bootstrap" } }, async (req, reply) => {
    const e = env(req);
    const topicRows = app.ada.sqlite
      .prepare("SELECT slug, kind, name_tr, name_en FROM topics ORDER BY kind, name_tr")
      .all() as { slug: string; kind: string; name_tr: string; name_en: string }[];
    const topics =
      topicRows.length > 0
        ? topicRows.map((t) => ({ slug: t.slug, kind: t.kind, label: { tr: t.name_tr, en: t.name_en } }))
        : TOPIC_SEEDS.map((t) => ({ slug: t.slug, kind: t.kind, label: { tr: t.tr, en: t.en } }));
    return respond(
      req,
      reply,
      e,
      ConfigResponseSchema,
      () => ({
        apiVersion: "0.1.0",
        serverTime: new Date(e.now).toISOString(),
        brand: {
          name: brand.name,
          taglineTr: brand.tagline_tr,
          taglineEn: brand.tagline_en,
          domain: brand.domain,
          socials: { ...brand.socials },
        },
        timeZone: "Europe/Nicosia",
        locales: LOCALES.map((l) => ({
          code: l.code,
          nativeName: l.nativeName,
          dir: l.dir,
          complete: l.complete,
        })),
        defaultLocale: "tr",
        regions: REGIONS.map((id) => ({ id, label: REGION_LABELS[id] })),
        categories: CATEGORIES.map((c) => ({
          slug: c.slug,
          label: { tr: c.tr, en: c.en },
          colorKey: c.colorKey,
          icon: c.icon,
        })),
        districts: DISTRICTS.map((d) => ({
          id: d.id,
          kind: d.kind,
          label: { tr: d.tr, en: d.en },
          parent: d.parent,
          lat: d.lat,
          lon: d.lon,
        })),
        topics,
        tabs: (["akis", "rehber", "kesfet", "kisa", "ara", "ben"] as const).map((id) => ({
          id,
          enabled: id !== "kisa",
        })),
        features: {
          askNews: Boolean(app.config.ANTHROPIC_API_KEY),
          shortMode: false,
          pushMobile: true,
          pushWeb: Boolean(app.config.VAPID_PUBLIC_KEY),
          digestAudio: true,
          ads: false,
          sponsors: false,
          electionMode: app.config.ADA_ELECTION_MODE,
          aiSummaries: true,
          analytics: true,
        },
        electionBanner: electionBannerOf(e),
        minVersions: { ios: "1.0.0", android: "1.0.0", web: null },
        limits: {
          excerptDisplay: LIMITS.excerptDisplay,
          maxPushPerDay: LIMITS.maxPushPerDay,
          historyMax: LIMITS.historyMax,
          bookmarksMax: LIMITS.bookmarksMax,
        },
        outbound: { rel: app.config.ADA_OUTBOUND_REL, utm: { ...UTM } },
        legal: {
          privacy: "/gizlilik",
          terms: "/kullanim-kosullari",
          imprint: "/kunye",
          cookies: "/cerez-politikasi",
          kvkk: "/kvkk-aydinlatma",
          takedown: "/icerik-kaldirma-ve-telif",
          publisher: "/yayinci-basvuru",
          corrections: "/duzeltmeler",
        },
        publicKeys: { vapid: app.config.VAPID_PUBLIC_KEY ?? null },
      }),
      // short: the admin election toggle / banner must reach clients within seconds
      { maxAge: 10, staleWhileRevalidate: 60 },
      app.config.NODE_ENV === "test" ? 0 : 2000,
    );
  });

  // ---- home --------------------------------------------------------------------------------------------------
  app.get(
    "/v1/feed/home",
    { schema: { tags: ["feed"], querystring: HomeQuerySchema, summary: "Home sections" } },
    async (req, reply) => {
      const e = env(req);
      const q = req.query as z.infer<typeof HomeQuerySchema>;
      return respond(req, reply, e, HomeFeedSchema, () =>
        buildHome(e, { region: q.region ?? "kktc", district: q.district }),
      );
    },
  );

  // ---- story listings ----------------------------------------------------------------------------------------
  const latestHandler = async (req: FastifyRequest, reply: FastifyReply) => {
    const e = env(req);
    const q = req.query as z.infer<typeof FeedScopeQuerySchema>;
    const region = (req.params as { region?: string }).region ?? q.region;
    const label = region ? regionLabel(e, region) : e.t("feed.latest");
    return storyListing(
      req,
      reply,
      e,
      { region, district: q.district, category: q.category, sort: q.sort },
      q,
      metaFor(
        e,
        q.sort === "popular" ? "popular" : "latest",
        region ?? "latest",
        label,
        desc(e, label),
        region ? `/?region=${region}` : "/",
        true,
      ),
    );
  };
  app.get(
    "/v1/feed/stories",
    { schema: { tags: ["feed"], querystring: FeedScopeQuerySchema } },
    latestHandler,
  );
  app.get(
    "/v1/feed/region/:region",
    {
      schema: {
        tags: ["feed"],
        params: z.object({ region: z.enum(REGIONS) }),
        querystring: FeedScopeQuerySchema,
      },
    },
    latestHandler,
  );

  app.get(
    "/v1/feed/breaking",
    { schema: { tags: ["feed"], querystring: FeedScopeQuerySchema } },
    async (req, reply) => {
      const e = env(req);
      const q = req.query as z.infer<typeof FeedScopeQuerySchema>;
      return storyListing(
        req,
        reply,
        e,
        { region: q.region, breaking: true },
        q,
        metaFor(
          e,
          "breaking",
          "son-dakika",
          e.t("feed.breaking"),
          desc(e, e.t("feed.breaking")),
          "/son-dakika",
        ),
      );
    },
  );

  app.get(
    "/v1/feed/for-you",
    { schema: { tags: ["feed"], querystring: PageQuerySchema } },
    async (req, reply) => {
      const e = env(req);
      if (!e.profile) return fail(reply, 401, "unauthorized", "Device token required");
      const q = req.query as z.infer<typeof PageQuerySchema>;
      const res = forYouPage(e, q);
      if (!res) return fail(reply, 400, "bad_request", "Invalid cursor");
      return respond(req, reply, e, StoryListingSchema, () => ({
        items: buildStoryCards(e, res.rows, { reasons: res.reasons }),
        nextCursor: res.nextCursor,
        meta: metaFor(e, "latest", "for-you", e.t("tab.akis"), desc(e, e.t("tab.akis")), "/", true),
      }));
    },
  );

  const pseudo = new Set<string>(PSEUDO_VIEWS);
  const categoryHandler = async (req: FastifyRequest, reply: FastifyReply) => {
    const e = env(req);
    const slug = (req.params as { slug: string }).slug;
    const q = req.query as z.infer<typeof FeedScopeQuerySchema>;
    if (pseudo.has(slug)) {
      const kind = slug === "son-dakika" ? "breaking" : slug === "populer" ? "popular" : "featured";
      const title =
        slug === "son-dakika"
          ? e.t("feed.breaking")
          : slug === "populer"
            ? e.t("feed.popular")
            : e.t("feed.highlights");
      const scope: ListScope =
        slug === "son-dakika"
          ? { breaking: true }
          : slug === "populer"
            ? { sort: "popular" }
            : { featured: true };
      return storyListing(
        req,
        reply,
        e,
        { ...scope, region: q.region, district: q.district },
        q,
        metaFor(e, kind, slug, title, desc(e, title), `/${slug}`),
      );
    }
    if (!isCategorySlug(slug)) return fail(reply, 404, "not_found", "Unknown category");
    const label = catLabel(e, slug);
    return storyListing(
      req,
      reply,
      e,
      { region: q.region, district: q.district, category: slug, sort: q.sort },
      q,
      metaFor(e, "category", slug, label, desc(e, label), `/${slug}`),
    );
  };
  const slugParams = z.object({ slug: z.string().min(1).max(80) });
  app.get(
    "/v1/categories/:slug/stories",
    { schema: { tags: ["feed"], params: slugParams, querystring: FeedScopeQuerySchema } },
    categoryHandler,
  );
  app.get(
    "/v1/feed/category/:slug",
    { schema: { tags: ["feed"], params: slugParams, querystring: FeedScopeQuerySchema } },
    categoryHandler,
  );

  const topicHandler = async (req: FastifyRequest, reply: FastifyReply) => {
    const e = env(req);
    const slug = (req.params as { slug: string }).slug;
    const q = req.query as z.infer<typeof FeedScopeQuerySchema>;
    const t = app.ada.sqlite.prepare("SELECT slug, name_tr, name_en FROM topics WHERE slug = ?").get(slug) as
      | { slug: string; name_tr: string; name_en: string }
      | undefined;
    if (!t) return fail(reply, 404, "not_found", "Unknown topic");
    const label = e.locale === "tr" ? t.name_tr : t.name_en;
    return storyListing(
      req,
      reply,
      e,
      { topicSlug: slug, region: q.region, sort: q.sort },
      q,
      metaFor(e, "topic", slug, label, desc(e, label), topicPath(slug)),
    );
  };
  app.get(
    "/v1/topics/:slug/stories",
    { schema: { tags: ["feed"], params: slugParams, querystring: FeedScopeQuerySchema } },
    topicHandler,
  );
  app.get(
    "/v1/feed/topic/:slug",
    { schema: { tags: ["feed"], params: slugParams, querystring: FeedScopeQuerySchema } },
    topicHandler,
  );

  const districtHandler = async (req: FastifyRequest, reply: FastifyReply) => {
    const e = env(req);
    const p = req.params as { id?: string; slug?: string };
    const id = p.id ?? (p.slug as string);
    const q = req.query as z.infer<typeof FeedScopeQuerySchema>;
    const d = DISTRICTS.find((x) => x.id === id);
    if (!d || !(DISTRICT_IDS as string[]).includes(id))
      return fail(reply, 404, "not_found", "Unknown district");
    const label = e.locale === "tr" ? d.tr : d.en;
    return storyListing(
      req,
      reply,
      e,
      { district: id, region: q.region, category: q.category, sort: q.sort },
      q,
      metaFor(e, "district", id, label, desc(e, label), districtPath(id)),
    );
  };
  app.get(
    "/v1/districts/:id/stories",
    {
      schema: {
        tags: ["feed"],
        params: z.object({ id: z.string().max(40) }),
        querystring: FeedScopeQuerySchema,
      },
    },
    districtHandler,
  );
  app.get(
    "/v1/feed/district/:slug",
    { schema: { tags: ["feed"], params: slugParams, querystring: FeedScopeQuerySchema } },
    districtHandler,
  );

  app.get(
    "/v1/popular",
    { schema: { tags: ["feed"], querystring: FeedScopeQuerySchema } },
    async (req, reply) => {
      const e = env(req);
      const q = req.query as z.infer<typeof FeedScopeQuerySchema>;
      return storyListing(
        req,
        reply,
        e,
        { region: q.region, district: q.district, category: q.category, sort: "popular" },
        q,
        metaFor(e, "popular", "populer", e.t("feed.popular"), desc(e, e.t("feed.popular")), "/populer"),
      );
    },
  );

  // ---- article listings: source hub + archive ---------------------------------------------------------------------
  function articleListing(
    req: FastifyRequest,
    reply: FastifyReply,
    e: FeedEnv,
    where: string,
    params: unknown[],
    page: { cursor?: string; limit: number },
    meta: ListingMeta,
    cc?: CacheControlOpts,
  ) {
    const cur: Cursor | null = decodeCursor(page.cursor);
    if (page.cursor && !cur) return fail(reply, 400, "bad_request", "Invalid cursor");
    const w = [`a.state = 'visible'`, where];
    const p = [...params];
    if (cur && "t" in cur) {
      w.push("(a.published_at < ? OR (a.published_at = ? AND a.id < ?))");
      p.push(cur.t, cur.t, cur.i);
    }
    const rows = app.ada.sqlite
      .prepare(`${ARTICLE_LIST_SQL} WHERE ${w.join(" AND ")} ORDER BY a.published_at DESC, a.id DESC LIMIT ?`)
      .all(...p, page.limit + 1) as ArticleListRow[];
    const more = rows.length > page.limit;
    const items = more ? rows.slice(0, page.limit) : rows;
    const last = items[items.length - 1];
    return respond(
      req,
      reply,
      e,
      ArticleListingSchema,
      () =>
        ({
          items: buildArticleCards(e, items),
          nextCursor: more && last ? encodeCursor({ t: last.published_at, i: last.id }) : null,
          meta,
        }) satisfies ArticleListing,
      cc,
    );
  }

  const sourceArticles = async (req: FastifyRequest, reply: FastifyReply) => {
    const e = env(req);
    const id = (req.params as { id: string }).id;
    const q = req.query as z.infer<typeof PageQuerySchema>;
    const s = app.ada.sqlite.prepare("SELECT id, name, status FROM sources WHERE id = ?").get(id) as
      | { id: string; name: string; status: string }
      | undefined;
    if (!s) return fail(reply, 404, "not_found", "Unknown source");
    if (s.status === "taken_down") return fail(reply, 410, "gone", "Source removed");
    return articleListing(
      req,
      reply,
      e,
      "a.source_id = ?",
      [id],
      q,
      metaFor(e, "source", id, s.name, desc(e, s.name), sourcePath(id)),
    );
  };
  const idParams = z.object({ id: z.string().max(64) });
  app.get(
    "/v1/sources/:id/articles",
    { schema: { tags: ["feed"], params: idParams, querystring: PageQuerySchema } },
    sourceArticles,
  );
  app.get(
    "/v1/feed/source/:id",
    { schema: { tags: ["feed"], params: idParams, querystring: PageQuerySchema } },
    sourceArticles,
  );

  const archive = async (req: FastifyRequest, reply: FastifyReply) => {
    const e = env(req);
    const p = req.params as { date?: string; yyyy?: string; mm?: string; dd?: string };
    const date = p.date ?? `${p.yyyy}-${p.mm}-${p.dd}`;
    if (!ArchiveParamsSchema.safeParse({ date }).success)
      return fail(reply, 400, "bad_request", "Invalid date");
    const [y, m, d] = date.split("-").map(Number) as [number, number, number];
    const from = kktcLocalToUtcIso(y, m, d);
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    const to = kktcLocalToUtcIso(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
    const q = req.query as z.infer<typeof PageQuerySchema>;
    const past = Date.parse(to) < e.now;
    const title = e.locale === "tr" ? `${d}.${m}.${y} haber arşivi` : `News archive ${date}`;
    return articleListing(
      req,
      reply,
      e,
      "a.published_at >= ? AND a.published_at < ?",
      [from, to],
      q,
      metaFor(
        e,
        "archive",
        date,
        title,
        desc(e, title),
        archivePath(String(y), String(m).padStart(2, "0"), String(d).padStart(2, "0")),
        !past,
      ),
      past ? { maxAge: 600, staleWhileRevalidate: 3600 } : PUBLIC,
    );
  };
  app.get(
    "/v1/archive/:date",
    {
      schema: {
        tags: ["feed"],
        params: z.object({ date: z.string().max(10) }),
        querystring: PageQuerySchema,
      },
    },
    archive,
  );
  app.get(
    "/v1/archive/:yyyy/:mm/:dd",
    {
      schema: {
        tags: ["feed"],
        params: z.object({ yyyy: z.string().length(4), mm: z.string().length(2), dd: z.string().length(2) }),
        querystring: PageQuerySchema,
      },
    },
    archive,
  );

  // ---- details ---------------------------------------------------------------------------------------------------
  const refParams = z.object({ ref: z.string().min(8).max(120) });
  app.get("/v1/stories/:ref", { schema: { tags: ["feed"], params: refParams } }, async (req, reply) => {
    const e = env(req);
    const f = findStory(e, (req.params as { ref: string }).ref);
    if (f.kind === "gone") return fail(reply, 410, "gone", "Removed");
    if (f.kind === "missing") return fail(reply, 404, "not_found", "Story not found");
    await warmStoryAi(f.row.id);
    return respond(req, reply, e, StoryDetailSchema, () => buildStoryDetail(e, f.row), DETAIL);
  });
  app.get("/v1/articles/:ref", { schema: { tags: ["feed"], params: refParams } }, async (req, reply) => {
    const e = env(req);
    const f = findArticle(e, (req.params as { ref: string }).ref);
    if (f.kind === "gone") return fail(reply, 410, "gone", "Removed");
    if (f.kind === "missing") return fail(reply, 404, "not_found", "Article not found");
    return respond(req, reply, e, ArticleDetailSchema, () => buildArticleDetail(e, f.row), DETAIL);
  });
  app.get(
    "/v1/related/:storyId",
    {
      schema: {
        tags: ["feed"],
        params: z.object({ storyId: z.string().min(8).max(120) }),
        querystring: z.object({ limit: z.coerce.number().int().min(1).max(12).default(6) }),
      },
    },
    async (req, reply) => {
      const e = env(req);
      const f = findStory(e, (req.params as { storyId: string }).storyId);
      if (f.kind !== "ok")
        return fail(
          reply,
          f.kind === "gone" ? 410 : 404,
          f.kind === "gone" ? "gone" : "not_found",
          "Story not found",
        );
      const limit = (req.query as { limit: number }).limit;
      const rows = relatedStories(e, f.row, limit);
      return respond(
        req,
        reply,
        e,
        z.object({ items: StoryListingSchema.shape.items, nextCursor: z.null() }),
        () => ({ items: buildStoryCards(e, rows), nextCursor: null }),
      );
    },
  );

  // ---- sources + topics -----------------------------------------------------------------------------------------
  app.get(
    "/v1/sources",
    { schema: { tags: ["feed"], querystring: z.object({ region: z.enum(REGIONS).optional() }) } },
    async (req, reply) => {
      const e = env(req);
      const region = (req.query as { region?: string }).region;
      return respond(
        req,
        reply,
        e,
        SourceListSchema,
        () => {
          const rows = app.ada.sqlite
            .prepare(
              `${SOURCE_SELECT} WHERE enabled = 1 AND status NOT IN ('taken_down','blocked') ${region ? "AND region = ?" : ""} ORDER BY weight DESC, name ASC`,
            )
            .all(since7(e), ...(region ? [region] : [])) as (SourceRow & { n7: number })[];
          return { items: rows.map((s) => publicSource(e, s)) };
        },
        { maxAge: 300, staleWhileRevalidate: 1800 },
      );
    },
  );
  app.get("/v1/sources/:id", { schema: { tags: ["feed"], params: idParams } }, async (req, reply) => {
    const e = env(req);
    const s = app.ada.sqlite
      .prepare(`${SOURCE_SELECT} WHERE id = ?`)
      .get(since7(e), (req.params as { id: string }).id) as (SourceRow & { n7: number }) | undefined;
    if (!s) return fail(reply, 404, "not_found", "Unknown source");
    if (s.status === "taken_down") return fail(reply, 410, "gone", "Source removed");
    return respond(req, reply, e, PublicSourceSchema, () => publicSource(e, s), {
      maxAge: 300,
      staleWhileRevalidate: 1800,
    });
  });

  app.get("/v1/topics", { schema: { tags: ["feed"] } }, async (req, reply) => {
    const e = env(req);
    return respond(
      req,
      reply,
      e,
      TopicListSchema,
      () => {
        const rows = app.ada.sqlite
          .prepare(
            `SELECT t.slug, t.kind, t.name_tr, t.name_en, t.district_id,
             (SELECT count(*) FROM story_topics st JOIN stories s ON s.id = st.story_id WHERE st.topic_id = t.id AND s.state = 'visible' AND s.last_published_at >= ?) AS n7
           FROM topics t ORDER BY n7 DESC, t.kind ASC, t.name_tr ASC`,
          )
          .all(since7(e)) as {
          slug: string;
          kind: "place" | "theme" | "org" | "person";
          name_tr: string;
          name_en: string;
          district_id: string | null;
          n7: number;
        }[];
        return {
          items: rows.map((t) => ({
            slug: t.slug,
            kind: t.kind,
            name: e.locale === "tr" ? t.name_tr : t.name_en,
            path: topicPath(t.slug),
            nameEn: t.name_en,
            storyCount7d: t.n7,
            districtId: t.district_id,
          })),
        };
      },
      { maxAge: 300, staleWhileRevalidate: 1800 },
    );
  });
};

export default plugin;
