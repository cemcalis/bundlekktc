import {
  CorrectionListSchema,
  SponsorEventSchema,
  TakedownAckSchema,
  TakedownCreateSchema,
} from "@ada/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { rateLimits } from "../../lib/rate-limit";
import { systemClock } from "../../lib/time";
import { recordSponsorEvent } from "./insights";
import { createTakedown, publicCorrections } from "./moderation";
import type { AdminDeps } from "./types";

/** Public (unauthenticated) routes owned by admin: takedown intake, corrections feed, sponsor counters. */
const plugin: FastifyPluginAsyncZod = async (app) => {
  const deps = (): AdminDeps => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log });

  app.post(
    "/v1/takedowns",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 hour" } },
      schema: {
        tags: ["moderation"],
        summary: "Publisher takedown / correction request (24 h interim measure)",
        body: TakedownCreateSchema,
        response: { 201: TakedownAckSchema },
      },
    },
    async (req, reply) => {
      reply.header("cache-control", "no-store");
      return reply.status(201).send(createTakedown(deps(), req.body));
    },
  );

  app.get(
    "/v1/corrections",
    {
      config: { rateLimit: rateLimits.read },
      schema: {
        tags: ["moderation"],
        summary: "Public corrections log",
        response: { 200: CorrectionListSchema },
      },
    },
    async (_req, reply) => {
      reply.header("cache-control", "public, max-age=300, stale-while-revalidate=3600");
      return publicCorrections(deps());
    },
  );

  app.post(
    "/v1/sponsors/:id/events",
    {
      config: { rateLimit: rateLimits.write },
      schema: {
        tags: ["sponsors"],
        summary: "Sponsor impression/click counter (live sponsors only)",
        params: z.object({ id: z.string().min(10).max(40) }),
        body: SponsorEventSchema,
        response: { 202: z.object({ counted: z.boolean() }) },
      },
    },
    async (req, reply) => {
      reply.header("cache-control", "no-store");
      return reply.status(202).send({ counted: recordSponsorEvent(deps(), req.params.id, req.body.kind) });
    },
  );
};
export default plugin;
