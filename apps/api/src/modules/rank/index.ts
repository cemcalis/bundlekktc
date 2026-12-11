import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { Scheduler } from "../../lib/scheduler";
import { refreshRanks } from "./job";

export * from "./foryou";
export * from "./job";
export * from "./scoring";

/** Rank module: refreshes heat / breaking / featured every 2 minutes (not under test). */
const plugin: FastifyPluginAsyncZod = async (app) => {
  const scheduler = new Scheduler({
    onError: (name, err) => app.log.error({ err, job: name }, "scheduled job failed"),
  });
  scheduler.add({
    name: "rank.refresh",
    everyMs: 120_000,
    jitterMs: 3_000,
    timeoutMs: 60_000,
    run: () => {
      const s = refreshRanks(app.ada, { electionMode: app.config.ADA_ELECTION_MODE });
      app.log.debug(s, "rank refresh");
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
