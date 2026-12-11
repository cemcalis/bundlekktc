import {
  AdminAddSourceSchema,
  AdminAlertSchema,
  AdminArticleActionSchema,
  AdminArticleListQuerySchema,
  AdminBulkAiSchema,
  AdminCorrectionCreateSchema,
  AdminDigestBuildSchema,
  AdminDigestEditSchema,
  AdminDigestWithdrawSchema,
  AdminDiscoverSchema,
  AdminElectionSchema,
  AdminLogQuerySchema,
  AdminMergeSchema,
  AdminPauseSchema,
  AdminRangeQuerySchema,
  AdminReportListQuerySchema,
  AdminResumeSchema,
  AdminScheduleSchema,
  AdminSettingKeySchema,
  AdminSettingPutSchema,
  AdminSocialEnqueueSchema,
  AdminSocialListQuerySchema,
  AdminSourceListQuerySchema,
  AdminSourcePatchSchema,
  AdminSponsorPatchSchema,
  AdminSponsorSchema,
  AdminStoryActionSchema,
  AdminStoryListQuerySchema,
  AdminTakedownListQuerySchema,
  AdminTakedownResolveSchema,
  AdminTestFeedSchema,
  ADMIN_TAGS as T,
} from "@ada/shared";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { errors } from "../../lib/errors";
import { rateLimits } from "../../lib/rate-limit";
import { systemClock } from "../../lib/time";
import { actorOf, requireAdmin } from "./auth";
import {
  approveDigest,
  buildDigestNow,
  editDigest,
  getDigestById,
  listDigests,
  withdrawDigest,
} from "./digests";
import { freshnessReport } from "./freshness";
import {
  analyticsOverview,
  createSponsor,
  defaultRange,
  deleteSponsor,
  listSponsors,
  retention,
  sharesByPlatform,
  updateSponsor,
} from "./insights";
import {
  acknowledgeTakedown,
  applyTakedownRoute,
  createCorrection,
  getTakedown,
  handleReport,
  listCorrections,
  listModerationLog,
  listReports,
  listTakedowns,
  resolveTakedown,
} from "./moderation";
import { healthBoard } from "./ops";
import {
  deleteSetting,
  ELECTION_BANNER_KEY,
  ELECTION_KEY,
  electionStatus,
  getSetting,
  logModeration,
  setSetting,
} from "./settings";
import {
  approveSocial,
  cancelSocial,
  enqueueSocial,
  getSocialPost,
  listSocialPosts,
  previewSocial,
  publishNowSocial,
  scheduleSocial,
  sendAlert,
  toPostDto,
} from "./social";
import type { IntakeOptions } from "./sources";
import {
  addSource,
  bulkEnableAi,
  discoverSource,
  patchSource,
  pauseSource,
  refreshPolicy,
  resumeSource,
  testFeed,
} from "./sources";
import {
  applyArticleAction,
  applyStoryAction,
  listArticles,
  listStories,
  mergeStoriesAction,
  storyDetail,
} from "./stories";
import type { AdminDeps } from "./types";

declare module "fastify" {
  interface FastifyInstance {
    /** Overrides for network-touching admin intake (tests inject a fake fetcher). */
    adminIntake: IntakeOptions;
  }
}

const IdParam = z.object({ id: z.string().min(1).max(80) });
const RefParam = z.object({ ref: z.string().min(1).max(80) });

/** All `/v1/admin/*` routes: bearer ADA_ADMIN_TOKEN on every one, strict rate limit, never cached. */
const plugin: FastifyPluginAsyncZod = async (app) => {
  const deps = (): AdminDeps => ({ db: app.ada, config: app.config, clock: systemClock, log: app.log });
  const o = <S extends object = object>(tag: string, summary: string, extra?: S) => ({
    onRequest: requireAdmin,
    config: { rateLimit: rateLimits.admin },
    schema: { tags: [tag], summary, ...(extra as S) },
  });
  const P = "/v1/admin";

  // ---------------- whoami / health / settings / election ----------------
  app.get(`${P}/me`, o(T.core, "Token check"), async () => ({
    ok: true,
    actor: "admin",
    election: electionStatus(deps()),
  }));
  app.get(`${P}/health`, o(T.ops, "Health / status board"), async () => healthBoard(deps(), app.ingest));

  app.get(
    `${P}/freshness`,
    o(T.ops, "Feed freshness: silent sources, image coverage, ingest lag"),
    async () => freshnessReport(deps()),
  );

  app.get(`${P}/election`, o(T.core, "Election mode status"), async () => electionStatus(deps()));
  app.put(
    `${P}/election`,
    o(T.core, "Toggle election mode (+ banner text); logged", { body: AdminElectionSchema }),
    async (req) => {
      const b = req.body;
      const d = deps();
      const before = electionStatus(d);
      d.db.sqlite.transaction(() => {
        setSetting(d, ELECTION_KEY, b.enabled);
        if (b.banner !== undefined) {
          if (b.banner) setSetting(d, ELECTION_BANNER_KEY, b.banner);
          else deleteSetting(d, ELECTION_BANNER_KEY);
        }
        logModeration(d, {
          actor: actorOf(req),
          action: b.enabled ? "election.on" : "election.off",
          subjectKind: "setting",
          subjectId: ELECTION_KEY,
          reason: b.reason ?? null,
          detail: { before: before.enabled, banner: b.banner ?? null },
        });
      })();
      return electionStatus(d);
    },
  );

  app.get(`${P}/settings`, o(T.core, "All settings (kv)"), async () => {
    const rows = app.ada.sqlite.prepare("SELECT key, value, updated_at FROM settings ORDER BY key").all() as {
      key: string;
      value: string;
      updated_at: string;
    }[];
    return {
      items: rows
        .filter((r) => !r.key.startsWith("sponsor.stats."))
        .map((r) => ({ key: r.key, value: getSetting(deps(), r.key, null), updatedAt: r.updated_at })),
    };
  });
  app.put(
    `${P}/settings/:key`,
    o(T.core, "Set a setting", {
      params: z.object({ key: AdminSettingKeySchema }),
      body: AdminSettingPutSchema,
    }),
    async (req) => {
      const { key } = req.params;
      if (key === ELECTION_KEY) throw errors.validation("use PUT /v1/admin/election");
      if (JSON.stringify(req.body.value ?? null).length > 8000) throw errors.validation("value too large");
      const d = deps();
      const before = getSetting(d, key, null);
      setSetting(d, key, req.body.value ?? null);
      logModeration(d, {
        actor: actorOf(req),
        action: "setting.set",
        subjectKind: "setting",
        subjectId: key,
        detail: { before },
      });
      return { key, value: req.body.value ?? null };
    },
  );
  app.delete(
    `${P}/settings/:key`,
    o(T.core, "Delete a setting", { params: z.object({ key: AdminSettingKeySchema }) }),
    async (req) => {
      const d = deps();
      const gone = deleteSetting(d, req.params.key);
      if (gone)
        logModeration(d, {
          actor: actorOf(req),
          action: "setting.delete",
          subjectKind: "setting",
          subjectId: req.params.key,
        });
      return { deleted: gone };
    },
  );

  // ---------------- sources ----------------
  app.get(
    `${P}/sources`,
    o(T.sources, "Sources with health and last runs", { querystring: AdminSourceListQuerySchema }),
    async (req) => {
      const health = new Map(app.ingest.health().map((h) => [h.sourceId, h]));
      const q = req.query;
      const qq = q.q?.toLowerCase();
      const items = app.ingest
        .getSources()
        .filter((s) => (q.enabled === undefined ? true : s.enabled === q.enabled))
        .filter((s) => (q.status ? s.status === q.status : true))
        .filter((s) => (qq ? s.id.includes(qq) || s.config.name.toLowerCase().includes(qq) : true))
        .map((s) => ({
          id: s.id,
          name: s.config.name,
          status: s.status,
          enabled: s.enabled,
          weight: s.config.weight,
          reuse: s.config.license.reuse,
          aiProcessing: s.config.license.aiProcessing,
          contentMode: s.config.content.mode,
          images: s.config.images,
          feeds: s.feeds.length,
          health: health.get(s.id) ?? null,
        }));
      return { items, total: items.length };
    },
  );
  app.get(
    `${P}/sources/runs`,
    o(T.sources, "Recent ingest runs", {
      querystring: z.object({
        sourceId: z.string().optional(),
        limit: z.coerce.number().int().min(1).max(200).default(50),
      }),
    }),
    async (req) => ({
      items: app.ingest.recentRuns(req.query.limit, req.query.sourceId),
    }),
  );
  app.get(
    `${P}/sources/:id`,
    o(T.sources, "One source (effective config, feeds, health, runs)", { params: IdParam }),
    async (req) => {
      const rec = app.ingest.getSource(req.params.id);
      if (!rec) throw errors.notFound("unknown source");
      return {
        source: rec,
        health: app.ingest.health().find((h) => h.sourceId === rec.id) ?? null,
        runs: app.ingest.recentRuns(20, rec.id),
      };
    },
  );
  app.patch(
    `${P}/sources/:id`,
    o(T.sources, "Override source switches (enabled, weight, license, content, images)", {
      params: IdParam,
      body: AdminSourcePatchSchema,
    }),
    async (req) => patchSource(deps(), app.ingest, req.params.id, req.body, actorOf(req)),
  );
  app.post(
    `${P}/sources/:id/pause`,
    o(T.sources, "Pause a source", { params: IdParam, body: AdminPauseSchema }),
    async (req) => {
      pauseSource(deps(), app.ingest, req.params.id, req.body.reason, actorOf(req));
      return { ok: true };
    },
  );
  app.post(
    `${P}/sources/:id/resume`,
    o(T.sources, "Resume a source", { params: IdParam, body: AdminResumeSchema }),
    async (req) => {
      resumeSource(deps(), app.ingest, req.params.id, actorOf(req), req.body);
      return { ok: true };
    },
  );
  app.post(
    `${P}/sources/:id/run`,
    o(T.sources, "Force-run ingest for one source", { params: IdParam }),
    async (req) => {
      const rec = app.ingest.getSource(req.params.id);
      if (!rec) throw errors.notFound("unknown source");
      if (rec.status === "taken_down") throw errors.conflict("source is under a takedown");
      const summary = await app.ingest.runIngest({ sourceId: rec.id, force: true });
      logModeration(deps(), {
        actor: actorOf(req),
        action: "source.run",
        subjectKind: "source",
        subjectId: rec.id,
        detail: summary.totals,
      });
      return summary;
    },
  );
  app.post(
    `${P}/sources/:id/refresh-policy`,
    o(T.sources, "Re-check robots/TDM and tighten AI if reserved", { params: IdParam }),
    async (req) => refreshPolicy(deps(), app.ingest, req.params.id, actorOf(req)),
  );
  app.post(
    `${P}/sources/discover`,
    o(T.sources, "Discover feeds for a site URL (proposal only, nothing saved)", {
      body: AdminDiscoverSchema,
    }),
    async (req) => discoverSource(app.ingest, req.body.url, app.adminIntake),
  );
  app.post(
    `${P}/sources/test-feed`,
    o(T.sources, "Dry-run a feed (fetch + parse + validate, no persistence)", { body: AdminTestFeedSchema }),
    async (req) => testFeed(app.ingest, req.body, app.adminIntake),
  );
  app.post(
    `${P}/sources`,
    o(T.sources, "Add a source (owner defaults: snippet+ai+link, aiProcessing excerpt unless reserved)", {
      body: AdminAddSourceSchema,
    }),
    async (req, reply) => {
      const r = await addSource(deps(), app.ingest, req.body, actorOf(req), app.adminIntake);
      return reply.status(201).send(r);
    },
  );
  app.post(
    `${P}/sources/bulk/enable-ai`,
    o(T.sources, 'Bulk "AI\'yi ac": enable AI for every source without publisher reservations', {
      body: AdminBulkAiSchema,
    }),
    async (req) => bulkEnableAi(deps(), app.ingest, actorOf(req), req.body),
  );

  // ---------------- stories / articles ----------------
  app.get(
    `${P}/stories`,
    o(T.stories, "List / search stories", { querystring: AdminStoryListQuerySchema }),
    async (req) => listStories(deps(), req.query),
  );
  app.get(
    `${P}/stories/:ref`,
    o(T.stories, "Story detail for moderation", { params: RefParam }),
    async (req) => storyDetail(deps(), req.params.ref),
  );
  app.post(
    `${P}/stories/:ref/actions`,
    o(
      T.stories,
      "Apply a moderation action (hide, pin, feature, headline, ai_block, sensitive, revert_ai, recompute ...)",
      { params: RefParam, body: AdminStoryActionSchema },
    ),
    async (req) => applyStoryAction(deps(), req.params.ref, req.body, actorOf(req)),
  );
  app.post(
    `${P}/stories/:ref/merge`,
    o(T.stories, "Merge this story into another", { params: RefParam, body: AdminMergeSchema }),
    async (req) => mergeStoriesAction(deps(), req.params.ref, req.body.into, actorOf(req), req.body.reason),
  );
  app.get(
    `${P}/articles`,
    o(T.stories, "List / search articles", { querystring: AdminArticleListQuerySchema }),
    async (req) => listArticles(deps(), req.query),
  );
  app.post(
    `${P}/articles/:ref/actions`,
    o(T.stories, "Article action: hide, unhide, split", { params: RefParam, body: AdminArticleActionSchema }),
    async (req) => applyArticleAction(deps(), req.params.ref, req.body, actorOf(req)),
  );

  // ---------------- takedowns / corrections / reports / log ----------------
  app.get(
    `${P}/takedowns`,
    o(T.moderation, "Takedown queue", { querystring: AdminTakedownListQuerySchema }),
    async (req) => listTakedowns(deps(), req.query),
  );
  app.get(`${P}/takedowns/:id`, o(T.moderation, "Takedown detail", { params: IdParam }), async (req) =>
    getTakedown(deps(), req.params.id),
  );
  app.post(
    `${P}/takedowns/:id/acknowledge`,
    o(T.moderation, "Acknowledge receipt", { params: IdParam }),
    async (req) => acknowledgeTakedown(deps(), req.params.id, actorOf(req)),
  );
  app.post(
    `${P}/takedowns/:id/apply`,
    o(T.moderation, "Apply the interim measure now (one transaction)", { params: IdParam }),
    async (req) => applyTakedownRoute(deps(), req.params.id, actorOf(req)),
  );
  app.post(
    `${P}/takedowns/:id/resolve`,
    o(T.moderation, "Decide or reject", { params: IdParam, body: AdminTakedownResolveSchema }),
    async (req) => resolveTakedown(deps(), req.params.id, req.body, actorOf(req)),
  );
  app.get(
    `${P}/corrections`,
    o(T.moderation, "Corrections (all)", {
      querystring: z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }),
    }),
    async (req) => listCorrections(deps(), req.query.limit),
  );
  app.post(
    `${P}/corrections`,
    o(T.moderation, "Publish a correction", { body: AdminCorrectionCreateSchema }),
    async (req, reply) => reply.status(201).send(createCorrection(deps(), req.body, actorOf(req))),
  );
  app.get(
    `${P}/reports`,
    o(T.moderation, "Reader reports (Hatali mi?)", { querystring: AdminReportListQuerySchema }),
    async (req) => listReports(deps(), req.query),
  );
  app.post(
    `${P}/reports/:id/handle`,
    o(T.moderation, "Mark a report handled", { params: IdParam }),
    async (req) => handleReport(deps(), req.params.id, actorOf(req)),
  );
  app.get(
    `${P}/moderation-log`,
    o(T.moderation, "Append-only moderation log", { querystring: AdminLogQuerySchema }),
    async (req) => listModerationLog(deps(), req.query),
  );

  // ---------------- social / alerts ----------------
  app.get(
    `${P}/social/posts`,
    o(T.social, "Social queue", { querystring: AdminSocialListQuerySchema }),
    async (req) => ({ items: listSocialPosts(deps(), req.query).items }),
  );
  app.get(`${P}/social/posts/:id`, o(T.social, "One post", { params: IdParam }), async (req) =>
    toPostDto(getSocialPost(deps(), req.params.id)),
  );
  app.post(
    `${P}/social/posts`,
    o(T.social, "Enqueue a post (policy gates apply)", { body: AdminSocialEnqueueSchema }),
    async (req, reply) => reply.status(201).send(toPostDto(enqueueSocial(deps(), req.body, actorOf(req)))),
  );
  app.get(
    `${P}/social/posts/:id/preview`,
    o(T.social, "Caption + hashtags + media preview", { params: IdParam }),
    async (req) => previewSocial(deps(), req.params.id),
  );
  app.post(`${P}/social/posts/:id/approve`, o(T.social, "Approve", { params: IdParam }), async (req) =>
    toPostDto(approveSocial(deps(), req.params.id, actorOf(req))),
  );
  app.post(
    `${P}/social/posts/:id/schedule`,
    o(T.social, "Schedule", { params: IdParam, body: AdminScheduleSchema }),
    async (req) => toPostDto(scheduleSocial(deps(), req.params.id, req.body.at, actorOf(req))),
  );
  app.post(`${P}/social/posts/:id/cancel`, o(T.social, "Cancel", { params: IdParam }), async (req) =>
    toPostDto(cancelSocial(deps(), req.params.id, actorOf(req))),
  );
  app.post(
    `${P}/social/posts/:id/publish`,
    o(T.social, "Publish now (dry run unless social is live)", { params: IdParam }),
    async (req) => publishNowSocial(deps(), req.params.id, actorOf(req)),
  );
  app.post(
    `${P}/alerts`,
    o(T.social, "Manual breaking alert: push + social (legal gates still apply)", { body: AdminAlertSchema }),
    async (req) => sendAlert(deps(), req.body, actorOf(req)),
  );

  // ---------------- digests ----------------
  app.get(
    `${P}/digests`,
    o(T.digest, "Digests", {
      querystring: z.object({ limit: z.coerce.number().int().min(1).max(100).default(30) }),
    }),
    async (req) => listDigests(deps(), req.query.limit),
  );
  app.get(`${P}/digests/:id`, o(T.digest, "One digest", { params: IdParam }), async (req) =>
    getDigestById(deps(), req.params.id),
  );
  app.post(
    `${P}/digests/build`,
    o(T.digest, "Build (or fetch) the digest of a date/edition", { body: AdminDigestBuildSchema }),
    async (req) => buildDigestNow(deps(), req.body.date, req.body.edition, actorOf(req)),
  );
  app.patch(
    `${P}/digests/:id`,
    o(T.digest, "Edit title/script/items/whatsapp text", { params: IdParam, body: AdminDigestEditSchema }),
    async (req) => editDigest(deps(), req.params.id, req.body, actorOf(req)),
  );
  app.post(`${P}/digests/:id/approve`, o(T.digest, "Approve / publish", { params: IdParam }), async (req) =>
    approveDigest(deps(), req.params.id, actorOf(req)),
  );
  app.post(
    `${P}/digests/:id/withdraw`,
    o(T.digest, "Withdraw", { params: IdParam, body: AdminDigestWithdrawSchema }),
    async (req) => withdrawDigest(deps(), req.params.id, req.body.reason, actorOf(req)),
  );

  // ---------------- analytics / sponsors ----------------
  const range = (q: z.infer<typeof AdminRangeQuerySchema>) => {
    const d = defaultRange(deps(), q.days ?? 7);
    return { from: q.from ?? d.from, to: q.to ?? d.to };
  };
  app.get(
    `${P}/analytics/overview`,
    o(T.insights, "Channel attribution, top stories, top searches, series", {
      querystring: AdminRangeQuerySchema,
    }),
    async (req) => analyticsOverview(deps(), range(req.query)),
  );
  app.get(
    `${P}/analytics/shares`,
    o(T.insights, "Shares by platform", { querystring: AdminRangeQuerySchema }),
    async (req) => sharesByPlatform(deps(), range(req.query)),
  );
  app.get(
    `${P}/analytics/retention`,
    o(T.insights, "Simple retention (D1/D7/D30 from device profiles)"),
    async () => retention(deps()),
  );
  app.get(`${P}/sponsors`, o(T.insights, "Sponsors with counters"), async () => listSponsors(deps()));
  app.post(
    `${P}/sponsors`,
    o(T.insights, "Create sponsor (always labeled Sponsorlu)", { body: AdminSponsorSchema }),
    async (req, reply) => reply.status(201).send(createSponsor(deps(), req.body, actorOf(req))),
  );
  app.patch(
    `${P}/sponsors/:id`,
    o(T.insights, "Update sponsor", { params: IdParam, body: AdminSponsorPatchSchema }),
    async (req) => updateSponsor(deps(), req.params.id, req.body, actorOf(req)),
  );
  app.delete(`${P}/sponsors/:id`, o(T.insights, "Delete sponsor", { params: IdParam }), async (req) =>
    deleteSponsor(deps(), req.params.id, actorOf(req)),
  );

  // ---------------- rehber hook ----------------
  app.get(
    `${P}/services/snapshots`,
    o(T.ops, "service_snapshots incl. failures / lastError"),
    async () => healthBoard(deps(), app.ingest).services,
  );
};

export default plugin;
