import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { Scheduler } from "../../lib/scheduler";
import { systemClock } from "../../lib/time";
import { checkAdminAuth } from "../admin/auth";
import { logModeration } from "../admin/settings";
import { OllamaEmbedder } from "../dedupe/embed";
import { listJudgments, OllamaJudge } from "../dedupe/judge";
import { possibleDuplicates } from "./duplicates";
import { getClusterMetrics } from "./engine";
import { BorderlineQueue, clusterCycle, judgeAndLink } from "./semantic";
import { mergeStories, undoMerge } from "./service";
import { listStoryMerges } from "./story-merges";
import { runStoryPass } from "./story-pass";

export * from "./duplicates";
export * from "./engine";
export * from "./pins";
export * from "./semantic";
export * from "./service";
export { CLUSTER_PARAMS } from "./similarity";
export * from "./story-merges";
export * from "./story-pass";

/**
 * Cluster module: runs the idempotent clustering batch every minute (not under test) and exposes
 * metrics for the admin token. Other modules call `clusterBatch(app.ada)` directly after ingest.
 */
const plugin: FastifyPluginAsyncZod = async (app) => {
  const scheduler = new Scheduler({
    onError: (name, err) => app.log.error({ err, job: name }, "scheduled job failed"),
  });
  // Free local AI (Ollama), strictly optional: no embedder / judge = the pure algorithmic pair model decides.
  const on = (v: string | undefined, dflt = true) =>
    v === undefined ? dflt : !/^(0|false|off|no)$/i.test(v);
  const semantic = app.config.NODE_ENV !== "test" && on(process.env.DEDUPE_SEMANTIC);
  const embedder = new OllamaEmbedder({ timeoutMs: 12_000, keepAlive: "3m" });
  const judge = new OllamaJudge({ keepAlive: "45s" });
  const probe = (check: () => Promise<boolean>) => {
    let at = 0;
    let ok = false;
    return async () => {
      if (Date.now() - at > (ok ? 120_000 : 30_000)) {
        ok = await check();
        at = Date.now();
      }
      return ok;
    };
  };
  const embedUp = probe(() => embedder.available());
  const judgeUp = probe(async () => {
    try {
      const r = await fetch(`${process.env.OLLAMA_URL ?? "http://127.0.0.1:11434"}/api/tags`, {
        signal: AbortSignal.timeout(1500),
      });
      const b = (await r.json()) as { models?: { name: string }[] };
      return (b.models ?? []).some((m) => m.name === judge.model || m.name.startsWith(`${judge.model}:`));
    } catch {
      return false;
    }
  });
  const queue = new BorderlineQueue();
  const judgeOn = semantic && on(process.env.DEDUPE_JUDGE);
  scheduler.add({
    name: "cluster.batch",
    everyMs: 60_000,
    jitterMs: 2_000,
    timeoutMs: 50_000,
    run: async () => {
      const useEmb = semantic && (await embedUp());
      const s = await clusterCycle(app.ada, {
        embedder: useEmb ? embedder : null,
        ...(judgeOn ? { borderlineSink: queue.map } : {}),
        embedLimit: 200,
      });
      queue.trim();
      if (s.cluster.processed > 0)
        app.log.info({ ...s.cluster, embedded: s.embed?.embedded ?? 0 }, "cluster batch");
    },
  });
  if (judgeOn) {
    scheduler.add({
      name: "cluster.judge",
      everyMs: 45_000,
      jitterMs: 3_000,
      // the first call may have to load the model (minutes on a busy 16 GB machine)
      timeoutMs: 200_000,
      run: async () => {
        if (queue.size === 0 || !(await judgeUp())) return;
        const cap = Number(process.env.DEDUPE_JUDGE_CAP ?? 8);
        const r = await judgeAndLink(app.ada, judge, queue.drain(cap * 3), cap);
        if (r.judged > 0) app.log.info({ judged: r.judged, linked: r.linked, ms: r.ms }, "dedupe judge");
      },
    });
  }
  // story-level merge pass: after clustering, merge recent stories that report one event (docs/DEDUPE.md section 8)
  if (semantic && on(process.env.DEDUPE_STORY_PASS)) {
    scheduler.add({
      name: "cluster.stories",
      everyMs: 5 * 60_000,
      jitterMs: 5_000,
      timeoutMs: 150_000,
      run: async () => {
        if (!(await embedUp())) return;
        const useJudge = judgeOn && (await judgeUp());
        const s = await runStoryPass(app.ada, {
          recentH: 10,
          judge: useJudge ? judge : null,
          judgeCap: Number(process.env.DEDUPE_STORY_JUDGE_CAP ?? 4),
        });
        if (s.merged > 0 || s.judged > 0)
          app.log.info(
            {
              merged: s.merged,
              judged: s.judged,
              judgeMerged: s.judgeMerged,
              borderline: s.borderline,
              ms: s.ms,
            },
            "story pass",
          );
      },
    });
  }
  if (app.config.NODE_ENV !== "test") {
    app.addHook("onReady", async () => {
      await scheduler.start();
    });
  }
  app.addHook("onClose", async () => {
    await scheduler.stop(2_000);
  });

  // admin: possible duplicate stories (+ merge via the existing POST /v1/admin/stories/:ref/merge)
  const AdminErr = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
  app.get(
    "/v1/admin/duplicates",
    {
      schema: {
        tags: ["admin"],
        summary:
          "Possible duplicate stories (same headline / same copy / same meaning) with a suggested merge",
        querystring: z.object({
          days: z.coerce.number().int().min(1).max(7).default(3),
          limit: z.coerce.number().int().min(1).max(300).default(100),
        }),
        response: { 200: z.object({ items: z.array(z.unknown()), count: z.number() }), 401: AdminErr },
      },
    },
    async (req, reply) => {
      const auth = checkAdminAuth(app.config, req.headers.authorization);
      if (!auth.ok) return reply.status(401).send({ error: { code: "unauthorized", message: auth.message } });
      const items = possibleDuplicates(app.ada, { days: req.query.days, limit: req.query.limit });
      return { items, count: items.length };
    },
  );
  const adminDeps = () => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log });
  app.post(
    "/v1/admin/duplicates/merge",
    {
      schema: {
        tags: ["admin"],
        summary:
          "One-click merge of a possible duplicate (from the /v1/admin/duplicates list): folds `from` into `into`",
        body: z.object({
          from: z.string().min(1),
          into: z.string().min(1),
          reason: z.string().max(300).optional(),
        }),
        response: {
          200: z.object({ kept: z.string(), dropped: z.string() }),
          401: AdminErr,
          404: AdminErr,
          409: AdminErr,
        },
      },
    },
    async (req, reply) => {
      const auth = checkAdminAuth(app.config, req.headers.authorization);
      if (!auth.ok) return reply.status(401).send({ error: { code: "unauthorized", message: auth.message } });
      const find = (ref: string) =>
        app.ada.sqlite.prepare("SELECT id, state FROM stories WHERE id = ? OR short_id = ?").get(ref, ref) as
          | { id: string; state: string }
          | undefined;
      const from = find(req.body.from);
      const into = find(req.body.into);
      if (!from || !into)
        return reply.status(404).send({ error: { code: "not_found", message: "Story not found" } });
      if (from.id === into.id || from.state !== "visible" || into.state !== "visible")
        return reply
          .status(409)
          .send({ error: { code: "conflict", message: "Both stories must be visible and different" } });
      app.ada.sqlite.transaction(() => {
        mergeStories(app.ada, into.id, from.id, {
          kind: "admin",
          actor: auth.actor,
          reason: req.body.reason ?? "possible duplicates list",
        });
        logModeration(adminDeps(), {
          actor: auth.actor,
          action: "story.merge",
          subjectKind: "story",
          subjectId: from.id,
          reason: req.body.reason ?? "possible duplicates list",
          detail: { into: into.id, via: "duplicates" },
        });
      })();
      return { kept: into.id, dropped: from.id };
    },
  );
  app.post(
    "/v1/admin/stories/:ref/unmerge",
    {
      schema: {
        tags: ["admin"],
        summary:
          "Undo the latest merge of this (absorbed) story: it becomes visible again with its own articles, both sides are pinned apart",
        params: z.object({ ref: z.string().min(1) }),
        response: {
          200: z.object({ restored: z.string(), from: z.string(), articles: z.number() }),
          401: AdminErr,
          404: AdminErr,
          409: AdminErr,
        },
      },
    },
    async (req, reply) => {
      const auth = checkAdminAuth(app.config, req.headers.authorization);
      if (!auth.ok) return reply.status(401).send({ error: { code: "unauthorized", message: auth.message } });
      const row = app.ada.sqlite
        .prepare("SELECT id FROM stories WHERE id = ? OR short_id = ?")
        .get(req.params.ref, req.params.ref) as { id: string } | undefined;
      if (!row) return reply.status(404).send({ error: { code: "not_found", message: "Story not found" } });
      try {
        const r = undoMerge(app.ada, row.id);
        logModeration(adminDeps(), {
          actor: auth.actor,
          action: "story.unmerge",
          subjectKind: "story",
          subjectId: row.id,
          detail: { from: r.from, articles: r.articles },
        });
        return r;
      } catch (e) {
        return reply.status(409).send({ error: { code: "conflict", message: (e as Error).message } });
      }
    },
  );
  app.get(
    "/v1/admin/story-merges",
    {
      schema: {
        tags: ["admin"],
        summary:
          "Audit of story merges (engine bridges, story pass, judge, admin), newest first; undo with POST /v1/admin/stories/:ref/unmerge",
        querystring: z.object({
          limit: z.coerce.number().int().min(1).max(500).default(100),
          kind: z.enum(["engine", "pass", "judge", "admin"]).optional(),
        }),
        response: { 200: z.object({ items: z.array(z.unknown()) }), 401: AdminErr },
      },
    },
    async (req, reply) => {
      const auth = checkAdminAuth(app.config, req.headers.authorization);
      if (!auth.ok) return reply.status(401).send({ error: { code: "unauthorized", message: auth.message } });
      return { items: listStoryMerges(app.ada.sqlite, req.query.limit, req.query.kind) };
    },
  );
  app.get(
    "/v1/admin/dedupe/judgments",
    {
      schema: {
        tags: ["admin"],
        summary: "Audit log of LLM judge decisions (newest first)",
        querystring: z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }),
        response: { 200: z.object({ items: z.array(z.unknown()) }), 401: AdminErr },
      },
    },
    async (req, reply) => {
      const auth = checkAdminAuth(app.config, req.headers.authorization);
      if (!auth.ok) return reply.status(401).send({ error: { code: "unauthorized", message: auth.message } });
      return { items: listJudgments(app.ada.sqlite, req.query.limit) };
    },
  );

  app.get(
    "/v1/internal/cluster/metrics",
    {
      schema: {
        tags: ["internal"],
        hide: true,
        response: { 200: z.record(z.string(), z.unknown()), 404: z.unknown() },
      },
    },
    async (req, reply) => {
      const token = app.config.ADA_ADMIN_TOKEN;
      if (!token || req.headers.authorization !== `Bearer ${token}`) {
        return reply.status(404).send({ error: { code: "not_found", message: "Route not found" } });
      }
      return { ...getClusterMetrics(), jobs: scheduler.status() };
    },
  );
};

export default plugin;
