import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import routes from "./routes";

export { type Briefing, BriefingSchema } from "./schema";
export { BRIEFING_APP_LINK, BRIEFING_PATH } from "./service";

/** Briefing module: GET /v1/briefing/today (no scheduler: built on demand and cached per edition). */
const plugin: FastifyPluginAsyncZod = async (app) => {
  await app.register(routes);
};

export default plugin;
