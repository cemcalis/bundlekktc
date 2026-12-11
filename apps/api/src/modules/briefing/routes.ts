import { resolveLocale } from "@ada/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { sendCacheable } from "../../lib/http-cache";
import { systemClock } from "../../lib/time";
import type { AiDeps } from "../ai/types";
import { BriefingQuerySchema, BriefingSchema } from "./schema";
import { getBriefing } from "./service";

const ErrorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

const plugin: FastifyPluginAsyncZod = async (app) => {
  const deps = (): AiDeps => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log });
  app.get(
    "/v1/briefing/today",
    {
      schema: {
        tags: ["ai"],
        summary: "Günün Özeti: 5-8 ranked stories with 2-sentence summaries and a timed spoken script",
        querystring: BriefingQuerySchema,
        response: { 200: BriefingSchema, 404: ErrorSchema },
      },
    },
    async (req, reply) => {
      const q = req.query;
      const locale = q.locale ?? resolveLocale(req.headers["accept-language"]);
      const body = await getBriefing(deps(), {
        locale,
        district: q.district,
        topic: q.topic,
        edition: q.edition,
      });
      if (!body) return reply.status(404).send({ error: { code: "not_found", message: "No briefing yet." } });
      return sendCacheable(req, reply, body, {
        maxAge: 60,
        sMaxAge: 300,
        staleWhileRevalidate: 600,
      });
    },
  );
};

export default plugin;
