import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { AppError, toErrorBody } from "../../lib/errors";
import publicRoutes from "./public";
import routes from "./routes";
import { installLiveElectionMode } from "./settings";

export * from "./service";

/**
 * Admin module: `/v1/admin/*` (bearer ADA_ADMIN_TOKEN), public takedown/corrections intake, and the live
 * election toggle (config.ADA_ELECTION_MODE becomes env OR settings['election.mode']).
 */
const plugin: FastifyPluginAsyncZod = async (app) => {
  installLiveElectionMode(app.config, app.ada);
  // The global handler reads `statusCode`; AppError carries `status`. Scoped handler keeps the envelope consistent.
  app.setErrorHandler((err, req, reply) => {
    const { status, body } = toErrorBody(err, req.id);
    if (status >= 500) req.log.error({ err }, "admin request failed");
    if (status === 429) {
      const ra =
        err instanceof AppError
          ? (err.details as { retryAfterSec?: number } | undefined)?.retryAfterSec
          : undefined;
      if (ra) void reply.header("retry-after", String(ra));
    }
    return reply.status(status).send(body);
  });
  if (!app.hasDecorator("adminIntake")) app.decorate("adminIntake", {});
  await app.register(publicRoutes);
  await app.register(routes);
  app.log.info({ adminEnabled: !!app.config.ADA_ADMIN_TOKEN }, "admin module ready");
};
export default plugin;
