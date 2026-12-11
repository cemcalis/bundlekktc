import {
  type AuthorDetail,
  AuthorDetailSchema,
  AuthorListSchema,
  LikeParamsSchema,
  LikeStateSchema,
  PageQuerySchema,
  TranslationSchema,
} from "@ada/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { errors } from "../../lib/errors";
import { sendCacheable } from "../../lib/http-cache";
import { rateLimitRoute } from "../../lib/rate-limit";
import { systemClock } from "../../lib/time";
import { translateStoryText } from "../ai/translate";
import { fail, makeEnv } from "../feed/ctx";
import { decodeCursor, encodeCursor } from "../feed/cursor";
import { seoFor } from "../feed/detail";
import { ARTICLE_LIST_SQL, type ArticleListRow, buildArticleCards } from "../feed/mapper";
import { authorPath, getAuthor, listAuthors } from "./authors";
import { likeState, setLike, subjectExists, voterHash } from "./likes";

export * from "./authors";

const LABELS = {
  tr: { label: "AI ile çevrildi", original: "Orijinalini gör" },
  en: { label: "Translated by AI", original: "See original" },
} as const;

/**
 * Engagement and reader-side extras: authors (byline pages), anonymous like counters, and the AI translation
 * of foreign-language articles. All anonymous; nothing here stores an id, IP or user agent in clear.
 */
const plugin: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/v1/authors",
    {
      schema: {
        tags: ["authors"],
        querystring: z.object({
          q: z.string().trim().max(80).optional(),
          limit: z.coerce.number().int().min(1).max(50).default(20),
        }),
        response: { 200: AuthorListSchema },
      },
    },
    async (req, reply) => {
      const { q, limit } = req.query;
      return sendCacheable(req, reply, JSON.stringify({ items: listAuthors(app.ada.sqlite, q, limit) }), {
        maxAge: 60,
        staleWhileRevalidate: 300,
        contentType: "application/json; charset=utf-8",
      });
    },
  );

  app.get(
    "/v1/authors/:key",
    {
      schema: {
        tags: ["authors"],
        params: z.object({ key: z.string().min(2).max(64) }),
        querystring: PageQuerySchema,
      },
    },
    async (req, reply) => {
      const env = makeEnv(app.ada, app.config, req, { personalize: false });
      const author = getAuthor(app.ada.sqlite, req.params.key);
      if (!author) return fail(reply, 404, "not_found", "Unknown author");
      const { cursor, limit } = req.query as { cursor?: string; limit: number };
      const cur = decodeCursor(cursor);
      if (cursor && !cur) return fail(reply, 400, "bad_request", "Invalid cursor");
      const w = ["a.state = 'visible'", "a.author_key = ?"];
      const p: unknown[] = [author.key];
      if (cur && "t" in cur) {
        w.push("(a.published_at < ? OR (a.published_at = ? AND a.id < ?))");
        p.push(cur.t, cur.t, cur.i);
      }
      const rows = app.ada.sqlite
        .prepare(
          `${ARTICLE_LIST_SQL} WHERE ${w.join(" AND ")} ORDER BY a.published_at DESC, a.id DESC LIMIT ?`,
        )
        .all(...p, limit + 1) as ArticleListRow[];
      const more = rows.length > limit;
      const items = more ? rows.slice(0, limit) : rows;
      const last = items[items.length - 1];
      const title = author.name;
      const description =
        env.locale === "tr"
          ? `${author.name} imzalı son haberler${author.sourceName ? ` (${author.sourceName})` : ""}.`
          : `Latest articles by ${author.name}${author.sourceName ? ` (${author.sourceName})` : ""}.`;
      const body = {
        author,
        listing: {
          items: buildArticleCards(env, items),
          nextCursor: more && last ? encodeCursor({ t: last.published_at, i: last.id }) : null,
          meta: {
            kind: "source" as const,
            slug: author.key,
            title,
            description,
            path: authorPath(author.key),
            total: author.articleCount,
            seo: seoFor(env, { title, description, path: authorPath(author.key), indexable: false }),
          },
        },
      } satisfies AuthorDetail;
      return sendCacheable(req, reply, JSON.stringify(AuthorDetailSchema.parse(body)), {
        maxAge: 60,
        staleWhileRevalidate: 300,
        contentType: "application/json; charset=utf-8",
      });
    },
  );

  // ---- likes -------------------------------------------------------------------------------------------------------
  const likeRoute = (method: "get" | "put" | "delete") => {
    app[method](
      "/v1/likes/:subject/:shortId",
      {
        ...(method === "get" ? rateLimitRoute("read") : rateLimitRoute("write")),
        schema: { tags: ["engage"], params: LikeParamsSchema, response: { 200: LikeStateSchema } },
      },
      async (req, reply) => {
        const { subject, shortId } = req.params;
        if (!subjectExists(app.ada.sqlite, subject, shortId)) throw errors.notFound("Unknown item");
        const voter = voterHash(req);
        reply.header("cache-control", "no-store");
        if (method === "get") return likeState(app.ada.sqlite, subject, shortId, voter);
        const out = setLike(app.ada.sqlite, subject, shortId, voter, method === "put", systemClock.now());
        if (out === "rate_limited") throw errors.rateLimited("Too many likes, try again later", 3600);
        return out;
      },
    );
  };
  likeRoute("get");
  likeRoute("put");
  likeRoute("delete");

  // ---- translation -------------------------------------------------------------------------------------------------
  app.get(
    "/v1/articles/:ref/translation",
    {
      ...rateLimitRoute("ai"),
      schema: {
        tags: ["ai"],
        params: z.object({ ref: z.string().min(8).max(120) }),
        querystring: z.object({ target: z.enum(["tr", "en"]).default("tr") }),
        response: { 200: TranslationSchema },
      },
    },
    async (req, reply) => {
      const { target } = req.query;
      const ref = req.params.ref.split("-").pop() as string; // `{slug}-{shortId}` or shortId
      const r = await translateStoryText(
        { db: app.ada, config: app.config, clock: systemClock, log: app.log },
        ref,
        target,
      );
      const L = LABELS[target];
      reply.header("cache-control", r.state === "ok" ? "public, max-age=300" : "no-store");
      return { ...r, target, label: L.label, originalLabel: L.original };
    },
  );
};

export default plugin;
