import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import feedRoutes from "./routes";
import widgetRoutes from "./widget";

export * from "./detail";
export * from "./mapper";
export * from "./queries";

/** Feed module plugin: public read API (routes.ts) plus the tiny widget payload (widget.ts). */
const plugin: FastifyPluginAsyncZod = async (app) => {
  await app.register(feedRoutes);
  await app.register(widgetRoutes);
};
export default plugin;
