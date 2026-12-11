import { EventAckSchema, EventBatchSchema } from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { toErrorBody } from "../../lib/errors";
import { type Clock, systemClock } from "../../lib/time";
import { recordEvents } from "./service";

export interface AnalyticsRoutesOptions {
  clock?: Clock;
}

const plugin: FastifyPluginAsyncZod<AnalyticsRoutesOptions> = async (app, opts) => {
  const clock = opts.clock ?? systemClock;
  app.setErrorHandler((err: unknown, req: FastifyRequest, reply: FastifyReply) => {
    const { status, body } = toErrorBody(err, req.id);
    if (status >= 500) req.log.error({ err }, "analytics request failed");
    return reply.status(status).send(body);
  });

  app.post(
    "/v1/events",
    {
      bodyLimit: 64 * 1024,
      config: { rateLimit: { max: 120, timeWindow: "1 minute" } },
      schema: {
        tags: ["analytics"],
        summary: "Anonymous analytics batch (analytics id, never the device token)",
        body: EventBatchSchema,
        response: { 200: EventAckSchema },
      },
    },
    async (req, reply) => {
      void reply.header("cache-control", "no-store");
      // Do-Not-Track / Global Privacy Control are honored server-side: nothing is stored.
      if (req.headers.dnt === "1" || req.headers["sec-gpc"] === "1") return { accepted: 0 };
      const accepted = recordEvents({ db: app.ada, config: app.config, clock, log: app.log }, req.body);
      return { accepted };
    },
  );
};

export default plugin;
