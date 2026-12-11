import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import routes, { type AccountRoutesOptions, defaultMail } from "./routes";

export { dataOwnerId } from "./link";

/** Accounts module (docs/GROWTH.md): /v1/accounts/* routes. Tables come from db/extras.ts (applyAccountTables). */
const plugin: FastifyPluginAsyncZod<AccountRoutesOptions> = async (app, opts) => {
  app.decorate("accounts", { mail: defaultMail(app.config) });
  await app.register(routes, opts);
};

// Not encapsulated: `app.accounts` (mail transport, JWKS fetcher) must be reachable by tests and other modules.
(plugin as unknown as Record<symbol, unknown>)[Symbol.for("skip-override")] = true;

export default plugin;
