import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { Scheduler } from "../../lib/scheduler";
import { systemClock } from "../../lib/time";
import { clusterBatch } from "../cluster/engine";
import adminRoutes from "./admin-routes";
import deviceRoutes from "./device-routes";
import {
  processDue,
  processReceipts,
  pruneTokens,
  pushEnabled,
  scanAuto,
  scanDigests,
  topUp,
  webPushEnabled,
} from "./service";
import { vapidFromEnv } from "./web-push";

export * from "./campaigns";
export * from "./device-settings";
export * from "./expo";
export * from "./inbox";
export * from "./rules";
export * from "./service";
export * from "./story-info";
export * from "./tables";
export * from "./templates";
export * from "./time";
export * from "./web-push";

declare module "fastify" {
  interface FastifyInstance {
    /** Ingest calls this when a tick stored new articles: cluster + auto scan within ~1.5 s (debounced). */
    pushKick?: () => void;
  }
}

/**
 * Push module. Public: `/v1/push/web-key`, device settings + inbox + open beacon + pairing (device bearer).
 * Admin: `/v1/admin/push/*` (Push Studio). Scheduler jobs (not started under test): auto scan ~20 s (also kicked right
 * after ingest stored new articles), due approvals/schedules 15 s, deferred top-up 2 min, digests 5 min, receipts
 * 10 min, retention 6 h. Dry run unless ADA_PUSH_ENABLED and a sender credential (Expo token / VAPID keys) exist.
 */
const plugin: FastifyPluginAsyncZod = async (app) => {
  const deps = () => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log });
  // Public VAPID application server key for browsers (PushManager.subscribe). Null when web push is not configured.
  app.get(
    "/v1/push/web-key",
    { schema: { tags: ["push"], response: { 200: z.object({ publicKey: z.string().nullable() }) } } },
    async (_req, reply) => {
      const v = vapidFromEnv({
        ...process.env,
        VAPID_PUBLIC_KEY: app.config.VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY: app.config.VAPID_PRIVATE_KEY,
      });
      void reply.header("cache-control", "public, max-age=3600");
      return { publicKey: v?.publicKey ?? null };
    },
  );
  await app.register(deviceRoutes, { deps });
  await app.register(adminRoutes, { deps });

  const scheduler = new Scheduler({
    onError: (name, err) => app.log.error({ err, job: name }, "scheduled job failed"),
  });
  // One in-flight fast pass at a time (scheduler tick and ingest kick share it).
  let running = false;
  const fast = async () => {
    if (running) return;
    running = true;
    try {
      clusterBatch(app.ada);
      const d = await scanAuto(deps());
      const sent = d.reduce((n, x) => n + x.sent, 0);
      if (d.length > 0)
        app.log.info(
          { stories: d.length, sent, dryRun: !pushEnabled(deps()) && !webPushEnabled(deps()) },
          "auto push scan",
        );
      await processDue(deps());
    } finally {
      running = false;
    }
  };
  let kickTimer: ReturnType<typeof setTimeout> | null = null;
  app.decorate("pushKick", () => {
    if (app.config.NODE_ENV === "test" || kickTimer) return;
    kickTimer = setTimeout(() => {
      kickTimer = null;
      fast().catch((err) => app.log.error({ err }, "push kick failed"));
    }, 1_500);
    kickTimer.unref?.();
  });
  scheduler.add({
    name: "push.auto",
    everyMs: 20_000,
    jitterMs: 2_000,
    timeoutMs: 60_000,
    runOnStart: false,
    run: fast,
  });
  scheduler.add({
    name: "push.topup",
    everyMs: 120_000,
    jitterMs: 5_000,
    timeoutMs: 100_000,
    runOnStart: false,
    run: async () => {
      await topUp(deps());
    },
  });
  scheduler.add({
    name: "push.digest",
    everyMs: 300_000,
    jitterMs: 5_000,
    timeoutMs: 100_000,
    runOnStart: false,
    run: async () => {
      await scanDigests(deps());
    },
  });
  scheduler.add({
    name: "push.receipts",
    everyMs: 600_000,
    jitterMs: 10_000,
    timeoutMs: 100_000,
    runOnStart: false,
    run: async () => {
      await processReceipts(deps());
    },
  });
  scheduler.add({
    name: "push.prune",
    everyMs: 6 * 3_600_000,
    jitterMs: 60_000,
    timeoutMs: 60_000,
    runOnStart: false,
    run: () => {
      const r = pruneTokens(deps());
      if (r.tokens + r.logs + r.inbox > 0) app.log.info(r, "push retention");
    },
  });
  if (app.config.NODE_ENV !== "test") {
    app.addHook("onReady", async () => {
      await scheduler.start();
    });
  }
  app.addHook("onClose", async () => {
    if (kickTimer) clearTimeout(kickTimer);
    await scheduler.stop(2_000);
  });
};

// Not encapsulated (same effect as fastify-plugin): `app.pushKick` must be visible to the ingest plugin.
(plugin as unknown as Record<symbol, unknown>)[Symbol.for("skip-override")] = true;

export default plugin;
