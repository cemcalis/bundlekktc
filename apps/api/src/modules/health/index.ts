import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";

const startedAt = Date.now();

const plugin: FastifyPluginAsyncZod = async (app) => {
  app.get(
    "/health",
    {
      schema: {
        tags: ["system"],
        summary: "Liveness probe",
        response: { 200: z.object({ status: z.literal("ok"), uptimeSeconds: z.number() }) },
      },
    },
    async () => ({ status: "ok" as const, uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) }),
  );

  app.get(
    "/ready",
    {
      schema: {
        tags: ["system"],
        summary: "Readiness probe (database reachable)",
        response: {
          200: z.object({ status: z.literal("ready") }),
          503: z.object({ error: z.object({ code: z.string(), message: z.string() }) }),
        },
      },
    },
    async (_req, reply) => {
      try {
        app.ada.sqlite.prepare("select 1").get();
        return { status: "ready" as const };
      } catch {
        return reply.status(503).send({ error: { code: "not_ready", message: "Database unavailable" } });
      }
    },
  );
};

export default plugin;
