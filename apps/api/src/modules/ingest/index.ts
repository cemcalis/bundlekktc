import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ensureTopicSeeds } from "../../db/topics-seed";
import { createIngestService, type IngestService } from "./service";

declare module "fastify" {
  interface FastifyInstance {
    /** Ingest service: runIngest, getSources, health, autodiscover ... (admin module wires routes to it). */
    ingest: IngestService;
  }
}

/**
 * Registers the ingest service on the app: syncs the source registry on boot, then (unless disabled)
 * runs the jittered per-feed scheduler. No HTTP routes here: the admin module exposes them.
 */
const plugin: FastifyPluginAsyncZod = async (app) => {
  const cfg = app.config;
  const svc = createIngestService({
    db: app.ada,
    log: app.log,
    onBoot: cfg.ADA_INGEST_ON_BOOT,
    // push-realtime: wake the push module (cluster + auto scan) right after new articles landed
    onNewItems: () => app.pushKick?.(),
  });
  app.decorate("ingest", svc);
  const { sync, errors } = svc.init();
  if (cfg.NODE_ENV !== "test") {
    const seeded = ensureTopicSeeds(app.ada);
    if (seeded) app.log.info({ seeded }, "topic catalogue seeded");
  }
  app.log.info({ ...sync, invalid: errors.length }, "source registry synced");
  for (const e of errors) app.log.warn({ entry: e }, "invalid source entry skipped");

  app.addHook("onReady", async () => {
    if (cfg.ADA_INGEST_ENABLED && cfg.NODE_ENV !== "test") await svc.start();
  });
  app.addHook("onClose", async () => {
    await svc.stop();
  });
};

// Not encapsulated (same effect as fastify-plugin): `app.ingest` must be visible to the admin module's routes.
(plugin as unknown as Record<symbol, unknown>)[Symbol.for("skip-override")] = true;

export default plugin;
export * from "./service";
