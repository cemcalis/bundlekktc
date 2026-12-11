import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { Scheduler } from "../../lib/scheduler";
import { systemClock } from "../../lib/time";
import routes, { type ProfileRoutesOptions } from "./routes";
import { runRetention } from "./service";

export * from "./service";

/** Profile module: /v1/devices/* routes plus the daily retention job (not started under test). */
const plugin: FastifyPluginAsyncZod<ProfileRoutesOptions> = async (app, opts) => {
  await app.register(routes, opts);

  const scheduler = new Scheduler({
    onError: (name, err) => app.log.error({ err, job: name }, "scheduled job failed"),
  });
  scheduler.add({
    name: "profile.retention",
    dailyAt: ["04:20"],
    jitterMs: 60_000,
    timeoutMs: 120_000,
    run: () => {
      const r = runRetention(
        { db: app.ada, config: app.config, clock: systemClock, log: app.log },
        new Date(systemClock.now()),
      );
      app.log.info(r, "profile retention");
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
