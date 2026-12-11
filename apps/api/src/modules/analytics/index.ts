import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { Scheduler } from "../../lib/scheduler";
import { systemClock } from "../../lib/time";
import routes, { type AnalyticsRoutesOptions } from "./routes";
import { rollupRecent, runRetention } from "./service";

export * from "./service";

/** Analytics module: POST /v1/events plus rollup (every 10 min) and retention (daily) jobs, not started under test. */
const plugin: FastifyPluginAsyncZod<AnalyticsRoutesOptions> = async (app, opts) => {
  await app.register(routes, opts);

  const deps = () => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log });
  const scheduler = new Scheduler({
    onError: (name, err) => app.log.error({ err, job: name }, "scheduled job failed"),
  });
  scheduler.add({
    name: "analytics.rollup",
    everyMs: 600_000,
    jitterMs: 5_000,
    timeoutMs: 120_000,
    run: () => {
      rollupRecent(deps());
    },
  });
  scheduler.add({
    name: "analytics.retention",
    dailyAt: ["04:40"],
    jitterMs: 60_000,
    timeoutMs: 120_000,
    run: () => {
      app.log.info(runRetention(deps(), new Date(systemClock.now())), "analytics retention");
    },
  });
  if (app.config.NODE_ENV !== "test") {
    app.addHook("onReady", async () => {
      await scheduler.start();
    });
  }
  app.addHook("onClose", async () => {
    await scheduler.stop(2_000);
  });
};

export default plugin;
