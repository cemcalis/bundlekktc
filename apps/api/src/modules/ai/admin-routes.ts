import { ADMIN_TAGS as T } from "@ada/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { errors } from "../../lib/errors";
import { rateLimits } from "../../lib/rate-limit";
import { systemClock } from "../../lib/time";
import { actorOf, requireAdmin } from "../admin/auth";
import { aiStatus, setDefaultOn, setPaused, setSourceOptOut } from "./backlog";
import { resetProviders } from "./select";
import type { AiDeps } from "./types";
import { SubmitSchema, submitUnit, takeWork } from "./work";

/** `/v1/admin/ai/*`: status card, pause / default-on / per-source switches, remote worker protocol. All bearer-guarded. */
const plugin: FastifyPluginAsyncZod = async (app) => {
  const deps = (): AiDeps => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log });
  const o = <S extends object = object>(summary: string, extra?: S) => ({
    onRequest: requireAdmin,
    config: { rateLimit: rateLimits.admin },
    schema: { tags: [T.ops], summary, ...(extra as S) },
  });
  const P = "/v1/admin/ai";

  app.get(
    `${P}/status`,
    o("AI provider status: model, queue, pass rate, latency, last error, owner default", {
      querystring: z.object({ health: z.coerce.boolean().optional() }),
    }),
    async (req) => aiStatus(deps(), { health: req.query.health === true }),
  );
  app.put(
    `${P}/pause`,
    o("Pause / resume all LLM calls (extractive text is served meanwhile); logged", {
      body: z.object({ paused: z.boolean() }),
    }),
    async (req) => {
      setPaused(deps(), req.body.paused, actorOf(req));
      return aiStatus(deps());
    },
  );
  app.put(
    `${P}/default`,
    o("Owner default: AI on for sources whose policy allows it (reversible); logged", {
      body: z.object({ enabled: z.boolean(), reason: z.string().trim().max(300).optional() }),
    }),
    async (req) => {
      setDefaultOn(deps(), req.body.enabled, actorOf(req), req.body.reason);
      return aiStatus(deps());
    },
  );
  app.put(
    `${P}/sources/:id`,
    o("Opt one source out of (or back into) the owner default; logged", {
      params: z.object({ id: z.string().min(1).max(80) }),
      body: z.object({ optOut: z.boolean() }),
    }),
    async (req) => {
      const exists = app.ada.sqlite.prepare("SELECT 1 AS x FROM sources WHERE id = ?").get(req.params.id);
      if (!exists) throw errors.notFound("Unknown source");
      setSourceOptOut(deps(), req.params.id, req.body.optOut, actorOf(req));
      return aiStatus(deps());
    },
  );
  app.post(`${P}/reset`, o("Forget breaker state and statistics of the local provider"), async () => {
    resetProviders();
    return { ok: true };
  });

  app.get(
    `${P}/work`,
    o("Remote worker: lease pending stories (pre-gates already applied)", {
      querystring: z.object({ limit: z.coerce.number().int().min(1).max(20).default(5) }),
    }),
    async (req) => takeWork(deps(), req.query.limit),
  );
  app.post(
    `${P}/submit`,
    o("Remote worker: submit a generated output; gates run again on the server", { body: SubmitSchema }),
    async (req) => {
      const r = await submitUnit(deps(), req.body);
      return r.status === "stale"
        ? { status: "stale" as const }
        : {
            status: "recorded" as const,
            state: r.ai.state,
            reason: r.ai.reason,
            failedGates: r.ai.failedGates,
          };
    },
  );
};

export default plugin;
