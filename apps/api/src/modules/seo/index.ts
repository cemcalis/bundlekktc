import {
  type CategorySlug,
  FEED_FORMATS,
  IndexationPolicySchema,
  SeoBlockSchema,
  SeoCheckResponseSchema,
  SitemapDayResponseSchema,
  SitemapIndexResponseSchema,
} from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { sendCacheable } from "../../lib/http-cache";
import { Scheduler } from "../../lib/scheduler";
import { systemClock } from "../../lib/time";
import { silentLog } from "../images/deps";
import { buildAtom, buildJsonFeed, buildRss, feedItems, feedMetaFor, parseFeedFile } from "./feeds";
import { indexNowBatch, indexNowStatus, isValidIndexNowKey } from "./indexnow";
import { evaluateIndexability, fullSweepIndexability, loadIndexationPolicy } from "./policy";
import { robotsData } from "./robots";
import { decideCanonical, getArticleByShortId, getStoryByShortId, seoBlockFor } from "./service";
import {
  buildNewsSitemapXml,
  buildSitemapIndexXml,
  buildSitemapXml,
  parseSitemapFile,
  sitemapDay,
  sitemapIndex,
} from "./sitemap";
import { laterIso } from "./text";

export * from "./service";

const XML = "application/xml; charset=utf-8";
const err = (reply: FastifyReply, status: number, code: string, message: string) =>
  reply.status(status).send({ error: { code, message } });
const E = z.unknown();

const plugin: FastifyPluginAsyncZod = async (app) => {
  const deps = () => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log ?? silentLog });
  const send = (
    req: FastifyRequest,
    reply: FastifyReply,
    payload: unknown,
    o: { maxAge: number; swr?: number; type?: string; lastModified?: string },
  ) =>
    sendCacheable(req, reply, payload, {
      maxAge: o.maxAge,
      sMaxAge: o.maxAge,
      staleWhileRevalidate: o.swr ?? o.maxAge * 2,
      ...(o.type ? { contentType: o.type } : {}),
      ...(o.lastModified ? { lastModified: new Date(o.lastModified) } : {}),
    });

  // ---------- sitemaps (xml for crawlers via the web proxy, json for tooling) ----------
  app.get(
    "/v1/seo/sitemaps/:file",
    {
      schema: {
        tags: ["seo"],
        summary:
          "Sitemap index / per-day files (articles, stories, images) / 48 h news sitemap; .xml or .json",
        params: z.object({ file: z.string().max(64) }),
        response: { 200: z.any(), 304: z.any(), 404: E },
      },
    },
    async (req, reply) => {
      const p = parseSitemapFile(req.params.file);
      if (!p) return err(reply, 404, "not_found", "Unknown sitemap");
      const d = deps();
      if (p.kind === "index") {
        const items = sitemapIndex(d);
        const lastmod = items.reduce((a, i) => laterIso(i.lastmod, a), "1970-01-01T00:00:00.000Z");
        if (p.format === "xml") {
          return send(req, reply, buildSitemapIndexXml(items), {
            maxAge: 300,
            type: XML,
            lastModified: lastmod,
          });
        }
        return send(
          req,
          reply,
          SitemapIndexResponseSchema.parse({ generatedAt: new Date(d.clock.now()).toISOString(), items }),
          {
            maxAge: 300,
          },
        );
      }
      const all = sitemapDay(d, p.kind, p.ymd ?? "");
      const page = all.slice((p.part - 1) * 50_000, p.part * 50_000);
      // The rolling news sitemap is declared in robots.txt, so a quiet 48 h answers 200 with an empty urlset.
      if (page.length === 0 && p.kind !== "news")
        return err(reply, 404, "not_found", "Empty or unknown sitemap");
      const lastmod = page.length
        ? page.reduce((a, e) => laterIso(e.lastmod, a), page[0]?.lastmod as string)
        : new Date(d.clock.now()).toISOString();
      if (p.format === "json") {
        return send(
          req,
          reply,
          SitemapDayResponseSchema.parse({
            kind: p.kind,
            day: p.ymd ?? "news",
            count: page.length,
            entries: page,
          }),
          { maxAge: p.kind === "news" ? 60 : 300 },
        );
      }
      const xml = p.kind === "news" ? buildNewsSitemapXml(page) : buildSitemapXml(page);
      return send(req, reply, xml, {
        maxAge: p.kind === "news" ? 60 : 300,
        type: XML,
        lastModified: lastmod,
      });
    },
  );

  // ---------- robots / policy ----------
  app.get(
    "/v1/seo/robots",
    { schema: { tags: ["seo"], response: { 200: z.any(), 304: z.any() } } },
    async (req, reply) => send(req, reply, robotsData(app.config), { maxAge: 3600 }),
  );
  app.get(
    "/v1/seo/robots.txt",
    { schema: { tags: ["seo"], response: { 200: z.any(), 304: z.any() } } },
    async (req, reply) =>
      send(req, reply, robotsData(app.config).text, { maxAge: 3600, type: "text/plain; charset=utf-8" }),
  );
  app.get(
    "/v1/seo/policy",
    {
      schema: {
        tags: ["seo"],
        summary: "Machine-readable indexation policy",
        response: { 200: IndexationPolicySchema, 304: z.any() },
      },
    },
    async (req, reply) => send(req, reply, loadIndexationPolicy(), { maxAge: 3600 }),
  );

  // ---------- feeds ----------
  app.get(
    "/v1/seo/feeds/:file",
    {
      schema: {
        tags: ["seo"],
        summary: `RSS 2.0 / Atom / JSON Feed per scope (all | category | region): <scope>.(${FEED_FORMATS.join("|")})`,
        params: z.object({ file: z.string().max(48) }),
        querystring: z.object({ limit: z.coerce.number().int().min(1).max(100).default(50) }),
        response: { 200: z.any(), 304: z.any(), 404: E },
      },
    },
    async (req, reply) => {
      const p = parseFeedFile(req.params.file);
      if (!p) return err(reply, 404, "not_found", "Unknown feed");
      const items = feedItems(deps(), p.scope, req.query.limit);
      const updated = items.reduce((a, i) => laterIso(i.updated, a), "2026-01-01T00:00:00.000Z");
      const meta = feedMetaFor(deps(), p.scope, p.name, p.format, updated);
      const o = { maxAge: 300, lastModified: updated };
      if (p.format === "rss")
        return send(req, reply, buildRss(meta, items), { ...o, type: "application/rss+xml; charset=utf-8" });
      if (p.format === "atom")
        return send(req, reply, buildAtom(meta, items), {
          ...o,
          type: "application/atom+xml; charset=utf-8",
        });
      return send(req, reply, JSON.stringify(buildJsonFeed(meta, items)), {
        ...o,
        type: "application/feed+json; charset=utf-8",
      });
    },
  );

  // ---------- IndexNow key file ----------
  app.get(
    "/v1/seo/indexnow/:file",
    {
      schema: {
        tags: ["seo"],
        summary: "IndexNow key file (<key>.txt)",
        params: z.object({ file: z.string().max(160) }),
        response: { 200: z.any(), 304: z.any(), 404: E },
      },
    },
    async (req, reply) => {
      const key = app.config.ADA_INDEXNOW_KEY;
      if (!isValidIndexNowKey(key) || req.params.file !== `${key}.txt`)
        return err(reply, 404, "not_found", "Not found");
      return send(req, reply, key, { maxAge: 86_400, type: "text/plain; charset=utf-8" });
    },
  );

  // ---------- per-page decisions (web middleware + seo-lint) ----------
  const subj = z.object({ kind: z.enum(["article", "story"]), shortId: z.string().regex(/^[0-9a-z]{8}$/) });
  app.get(
    "/v1/seo/check/:kind/:shortId",
    {
      schema: {
        tags: ["seo"],
        summary: "Indexation decision of one page (noindex parity for seo-lint)",
        params: subj,
        response: { 200: SeoCheckResponseSchema, 304: z.any(), 404: E },
      },
    },
    async (req, reply) => {
      const { kind, shortId } = req.params;
      const row =
        kind === "article" ? getArticleByShortId(deps(), shortId) : getStoryByShortId(deps(), shortId);
      if (!row) return err(reply, 404, "not_found", "Unknown page");
      const decision = evaluateIndexability(deps(), row);
      const block = decision.status === 410 ? null : seoBlockFor(deps(), kind, shortId)?.block;
      const body = {
        kind,
        shortId,
        indexable: decision.indexable,
        robots: decision.robots,
        status: decision.status,
        reasons: decision.reasons,
        canonical: block?.canonical ?? null,
      };
      return send(req, reply, body, { maxAge: 60 });
    },
  );
  app.get(
    "/v1/seo/block/:kind/:shortId",
    {
      schema: {
        tags: ["seo"],
        summary: "Full SEO block (meta, robots, canonical, hreflang, JSON-LD) of an article or story page",
        params: subj,
        querystring: z.object({ locale: z.enum(["tr", "en"]).default("tr") }),
        response: { 200: SeoBlockSchema, 304: z.any(), 404: E, 410: E },
      },
    },
    async (req, reply) => {
      const r = seoBlockFor(deps(), req.params.kind, req.params.shortId, req.query.locale);
      if (!r) return err(reply, 404, "not_found", "Unknown page");
      if (!r.block) return err(reply, 410, "gone", "Page removed");
      return send(req, reply, r.block, { maxAge: 60 });
    },
  );
  app.get(
    "/v1/seo/resolve/:kind/:segment",
    {
      schema: {
        tags: ["seo"],
        summary:
          "Canonical redirect / 410 / 404 decision for a page request (always 200; the web app maps it to an HTTP status)",
        params: z.object({ kind: z.enum(["article", "story"]), segment: z.string().max(160) }),
        querystring: z.object({ category: z.string().max(40).optional() }),
        response: { 200: z.any() },
      },
    },
    async (req, reply) => {
      const dec = decideCanonical(deps(), req.params.kind, {
        segment: req.params.segment,
        ...(req.query.category ? { category: req.query.category as CategorySlug } : {}),
      });
      return reply.header("cache-control", "public, max-age=30").send(dec);
    },
  );

  // ---------- internal status (admin token) ----------
  app.get(
    "/v1/internal/seo/status",
    { schema: { tags: ["internal"], hide: true, response: { 200: z.any(), 404: E } } },
    async (req, reply) => {
      const t = app.config.ADA_ADMIN_TOKEN;
      if (!t || req.headers.authorization !== `Bearer ${t}`)
        return err(reply, 404, "not_found", "Route not found");
      return { indexnow: indexNowStatus(deps()), policyVersion: loadIndexationPolicy().version };
    },
  );

  // ---------- scheduler: publish stage (indexable decision + IndexNow batches) ----------
  const scheduler = new Scheduler({
    onError: (name, e) => app.log.error({ err: e, job: name }, "scheduled job failed"),
  });
  scheduler.add({
    name: "seo.publish",
    everyMs: 120_000,
    jitterMs: 5_000,
    timeoutMs: 100_000,
    runOnStart: true,
    run: async () => {
      const r = await indexNowBatch(deps());
      if (r.announced || r.failed) app.log.info(r, "seo publish batch");
    },
  });
  if (app.config.NODE_ENV !== "test") {
    app.addHook("onReady", async () => {
      // One full pass first: a source-config sync on this boot can change `indexable` for many rows.
      try {
        const r = fullSweepIndexability(deps());
        if (r.changes.length)
          app.log.info({ checked: r.checked, flipped: r.changes.length }, "indexability boot sweep");
      } catch (e) {
        app.log.error({ err: e }, "indexability boot sweep failed");
      }
      scheduler.start();
    });
  }
  app.addHook("onClose", async () => scheduler.stop(2_000));
};

export default plugin;
