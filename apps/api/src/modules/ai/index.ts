import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { Scheduler } from "../../lib/scheduler";
import { systemClock } from "../../lib/time";
import adminRoutes from "./admin-routes";
import { purgeAskLogs } from "./ask";
import { runBacklog } from "./backlog";
import { buildDigest, currentEdition, kktcDate } from "./digest";
import { ensureStoryAi } from "./pipeline";
import routes from "./routes";
import { resolveMode } from "./select";
import type { AiDeps } from "./types";

export * from "./service";

const ENRICH_PER_RUN = 8;

/**
 * AI module: routes (/v1/ask, /v1/digest/*, /v1/reports) plus scheduler jobs (not run under test):
 * enrichment of eligible stories (>= 2 sources or featured), the two daily digests, Ask-log purge.
 */
const plugin: FastifyPluginAsyncZod = async (app) => {
  await app.register(routes);
  await app.register(adminRoutes);

  const deps = (): AiDeps => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log });
  const seen = new Map<string, string>();
  const scheduler = new Scheduler({
    onError: (name, err) => app.log.error({ err, job: name }, "scheduled job failed"),
  });
  scheduler.add({
    name: "ai.enrich",
    everyMs: 120_000,
    jitterMs: 5_000,
    timeoutMs: 110_000,
    run: async () => {
      // local / tiered mode: the backlog worker below owns enrichment (breaking first, budgeted, any story count)
      const mode = resolveMode(deps());
      if (mode === "local" || mode === "tiered") return;
      const rows = app.ada.sqlite
        .prepare(
          `SELECT id, updated_at FROM stories WHERE state = 'visible' AND ai_blocked = 0 AND (source_count >= 2 OR is_featured = 1)
           ORDER BY heat DESC, last_published_at DESC LIMIT 60`,
        )
        .all() as { id: string; updated_at: string }[];
      let done = 0;
      for (const r of rows) {
        if (done >= ENRICH_PER_RUN) break;
        if (seen.get(r.id) === r.updated_at) continue;
        await ensureStoryAi(deps(), r.id);
        seen.set(r.id, r.updated_at);
        done++;
      }
      if (done > 0) app.log.info({ done }, "ai enrich");
    },
  });
  scheduler.add({
    name: "ai.backlog",
    everyMs: 20_000,
    jitterMs: 2_000,
    timeoutMs: 6 * 60_000,
    runOnStart: false,
    run: async (ctx) => {
      const r = await runBacklog(deps(), { maxMs: 5 * 60_000, signal: ctx.signal });
      if (r.processed > 0) app.log.info(r, "ai backlog");
    },
  });
  scheduler.add({
    name: "ai.digest",
    dailyAt: ["07:05", "18:05"],
    run: async () => {
      const d = deps();
      await buildDigest(d, kktcDate(d.clock.now()), currentEdition(d.clock.now()));
    },
  });
  scheduler.add({ name: "ai.purge-ask-logs", dailyAt: ["03:30"], run: () => void purgeAskLogs(deps()) });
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
