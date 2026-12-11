import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";

export * from "./service";

/** Content module has no routes; it exports pure policy functions (service.ts). */
const plugin: FastifyPluginAsyncZod = async () => {};
export default plugin;
