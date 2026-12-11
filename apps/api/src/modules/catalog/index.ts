import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import routes, { type CatalogRoutesOptions } from "./routes";

export { applyOnboarding, Catalog, followMany, followPackage, unfollowPackage } from "./service";

/** Catalog module: content store, curated packages, onboarding suggestions, "Benim Ada'm" (/v1/catalog/*). */
const plugin: FastifyPluginAsyncZod<CatalogRoutesOptions> = async (app, opts) => {
  await app.register(routes, opts);
};
export default plugin;
