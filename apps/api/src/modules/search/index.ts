import {
  SearchQuerySchema,
  SearchResponseSchema,
  SuggestQuerySchema,
  SuggestResponseSchema,
} from "@ada/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { sendCacheable } from "../../lib/http-cache";
import { fail, makeEnv } from "../feed/ctx";
import { buildSearch, suggest, trendingQueries } from "./query";

export * from "./query";

const iso = z.string().datetime({ offset: true }).optional();
const QuerySchema = SearchQuerySchema.extend({ source: z.string().max(80).optional(), from: iso, to: iso });

/** Search module: Turkish-folded FTS5 search, typeahead and trending queries. */
const plugin: FastifyPluginAsyncZod = async (app) => {
  const json = { contentType: "application/json; charset=utf-8" } as const;

  app.get("/v1/search", { schema: { tags: ["search"], querystring: QuerySchema } }, async (req, reply) => {
    const q = req.query as z.infer<typeof QuerySchema>;
    const env = makeEnv(app.ada, app.config, req);
    if (q.cursor) {
      try {
        JSON.parse(Buffer.from(q.cursor, "base64url").toString("utf8"));
      } catch {
        return fail(reply, 400, "bad_request", "Invalid cursor");
      }
    }
    const body = SearchResponseSchema.parse(
      buildSearch(env, q, {
        region: q.region,
        category: q.category,
        district: q.district,
        source: q.source,
        from: q.from,
        to: q.to,
      }),
    );
    return sendCacheable(req, reply, JSON.stringify(body), {
      scope: env.profile ? "private" : "public",
      maxAge: 15,
      staleWhileRevalidate: 60,
      ...json,
    });
  });

  app.get(
    "/v1/search/suggest",
    { schema: { tags: ["search"], querystring: SuggestQuerySchema } },
    async (req, reply) => {
      const q = req.query as z.infer<typeof SuggestQuerySchema>;
      const env = makeEnv(app.ada, app.config, req, { personalize: false });
      const body = SuggestResponseSchema.parse({ q: q.q, suggestions: suggest(env, q.q, q.limit) });
      return sendCacheable(req, reply, JSON.stringify(body), {
        maxAge: 30,
        staleWhileRevalidate: 120,
        ...json,
      });
    },
  );

  app.get("/v1/search/trending", { schema: { tags: ["search"] } }, async (req, reply) => {
    const env = makeEnv(app.ada, app.config, req, { personalize: false });
    return sendCacheable(req, reply, JSON.stringify({ items: trendingQueries(env, 10) }), {
      maxAge: 120,
      staleWhileRevalidate: 600,
      ...json,
    });
  });
};

export default plugin;
