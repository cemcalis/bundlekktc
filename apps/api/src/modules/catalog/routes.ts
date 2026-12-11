import {
  CatalogPackageDetailSchema,
  CatalogPackageListSchema,
  CatalogSearchQuerySchema,
  CatalogSearchResultSchema,
  CatalogSourceListSchema,
  CatalogSourceQuerySchema,
  CatalogSuggestionsSchema,
  CatalogSuggestQuerySchema,
  FollowPackageResultSchema,
  MyAdaSchema,
  OnboardingInputSchema,
  OnboardingResultSchema,
} from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { errors } from "../../lib/errors";
import { cacheControl, etagMatches, etagOf } from "../../lib/http-cache";
import { rateLimitRoute } from "../../lib/rate-limit";
import { type Clock, systemClock } from "../../lib/time";
import { makeEnv } from "../feed/ctx";
import { type Deps, type DeviceRow, resolveDevice } from "../profile/service";
import { applyOnboarding, Catalog, followPackage, unfollowPackage } from "./service";

export interface CatalogRoutesOptions {
  clock?: Clock;
}

const idParams = z.object({ id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}$/) });

const plugin: FastifyPluginAsyncZod<CatalogRoutesOptions> = async (app, opts) => {
  const clock = opts.clock ?? systemClock;
  const deps = (): Deps => ({ db: app.ada, config: app.config, clock, log: app.log });
  const catalog = (req: FastifyRequest) =>
    new Catalog(app.ada, makeEnv(app.ada, app.config, req, { personalize: false }));
  const auth = (req: FastifyRequest): DeviceRow => {
    const d = resolveDevice(deps(), req.headers.authorization);
    if (!d) throw errors.unauthorized("Device token required");
    return d;
  };

  /** Public, locale-dependent JSON with a validated shape, an ETag and a CDN-friendly lifetime. */
  const send = <S extends z.ZodType>(
    req: FastifyRequest,
    reply: FastifyReply,
    schema: S,
    body: z.input<S>,
  ) => {
    const text = JSON.stringify(schema.parse(body));
    const etag = etagOf(text);
    void reply
      .header("etag", etag)
      .header("cache-control", cacheControl({ maxAge: 120, sMaxAge: 300, staleWhileRevalidate: 900 }))
      .header("vary", "Accept-Encoding, Accept-Language");
    if (etagMatches(req.headers["if-none-match"] as string | undefined, etag))
      return reply.status(304).send();
    return reply.header("content-type", "application/json; charset=utf-8").send(text);
  };

  // Everything bearer-scoped is private; public readers set their own headers in `send`.
  app.addHook("onSend", async (req, reply, payload) => {
    if (req.headers.authorization && !reply.getHeader("cache-control")) {
      void reply.header("cache-control", "private, no-store");
      void reply.header("vary", "Authorization");
    }
    return payload;
  });

  app.get(
    "/v1/catalog/sources",
    {
      schema: {
        tags: ["catalog"],
        summary: "Content store: publisher tiles",
        querystring: CatalogSourceQuerySchema,
      },
    },
    async (req, reply) =>
      send(
        req,
        reply,
        CatalogSourceListSchema,
        catalog(req).sources(req.query as z.infer<typeof CatalogSourceQuerySchema>),
      ),
  );

  app.get(
    "/v1/catalog/packages",
    { schema: { tags: ["catalog"], summary: "Curated topic packages" } },
    async (req, reply) => send(req, reply, CatalogPackageListSchema, { items: catalog(req).packages() }),
  );

  app.get(
    "/v1/catalog/packages/:id",
    { schema: { tags: ["catalog"], summary: "One package with its sources and topics", params: idParams } },
    async (req, reply) =>
      send(
        req,
        reply,
        CatalogPackageDetailSchema,
        catalog(req).packageDetail((req.params as { id: string }).id),
      ),
  );

  app.get(
    "/v1/catalog/search",
    {
      schema: {
        tags: ["catalog"],
        summary: "Search publishers, topics and packages",
        querystring: CatalogSearchQuerySchema,
      },
    },
    async (req, reply) => {
      const q = req.query as z.infer<typeof CatalogSearchQuerySchema>;
      return send(req, reply, CatalogSearchResultSchema, catalog(req).search(q.q, q.limit));
    },
  );

  app.get(
    "/v1/catalog/suggestions",
    {
      schema: {
        tags: ["catalog"],
        summary: "Onboarding: interest chips plus cold-start package/source suggestions (no device needed)",
        querystring: CatalogSuggestQuerySchema,
      },
    },
    async (req, reply) =>
      send(
        req,
        reply,
        CatalogSuggestionsSchema,
        catalog(req).suggestions(req.query as z.output<typeof CatalogSuggestQuerySchema>),
      ),
  );

  app.post(
    "/v1/catalog/packages/:id/follow",
    {
      ...rateLimitRoute("auth"),
      schema: {
        tags: ["catalog"],
        summary: "Bulk-follow a package (mutes win)",
        params: idParams,
        response: { 200: FollowPackageResultSchema },
      },
    },
    async (req) => {
      const d = auth(req);
      return followPackage(deps(), catalog(req), d.id, (req.params as { id: string }).id);
    },
  );

  app.delete(
    "/v1/catalog/packages/:id/follow",
    {
      schema: {
        tags: ["catalog"],
        summary: "Unfollow a package's items (items another followed package needs stay)",
        params: idParams,
        response: { 200: z.object({ removed: z.number().int() }) },
      },
    },
    async (req) => unfollowPackage(deps(), catalog(req), auth(req).id, (req.params as { id: string }).id),
  );

  app.post(
    "/v1/catalog/onboarding",
    {
      ...rateLimitRoute("auth"),
      schema: {
        tags: ["catalog"],
        summary:
          "Apply interest chips / district / packages as follows (skippable; device created lazily by the client)",
        body: OnboardingInputSchema,
        response: { 200: OnboardingResultSchema },
      },
    },
    async (req) =>
      applyOnboarding(deps(), catalog(req), auth(req), req.body as z.output<typeof OnboardingInputSchema>),
  );

  app.get(
    "/v1/catalog/me",
    {
      schema: {
        tags: ["catalog"],
        summary: "Benim Ada'm: followed publishers, topics, packages",
        response: { 200: MyAdaSchema },
      },
    },
    async (req) => catalog(req).me(deps(), auth(req).id),
  );
};

export default plugin;
