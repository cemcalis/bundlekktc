import { randomInt } from "node:crypto";
import { storyPath } from "@ada/shared";
import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { newId, nowIso } from "../../db/util";
import { errors } from "../../lib/errors";
import { systemClock } from "../../lib/time";
import { actorOf, requireAdmin } from "../admin/auth";
import { logModeration } from "../admin/settings";
import { defaultIsElectionMode } from "../content/election";
import {
  AudienceSchema,
  type CampaignRow,
  campaignDelivery,
  createCampaign,
  dashboard,
  getCampaign,
  listCampaigns,
  transition,
  VariantsSchema,
} from "./campaigns";
import { getPause, getRules, PushRulesSchema, resetRules, setPause, updateRules } from "./rules";
import {
  decideCampaign,
  estimateAudience,
  loadRecipients,
  type PushDeps,
  pushEnabled,
  sendManualCampaign,
  webPushEnabled,
} from "./service";
import { evaluateStory, legalGate, loadStory } from "./story-info";
import { vapidFromEnv } from "./web-push";

const IdParam = z.object({ id: z.string().min(1).max(80) });
const ShortId = z.string().regex(/^[0-9a-z]{8}$/);
const sendLimit = { max: 20, timeWindow: "1 minute" } as const;

const ComposeBody = z.object({
  tier: z.enum(["breaking", "important", "digest"]).default("important"),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(240),
  /** Locale variants (tr/en/...); a device gets its own language, then tr, then the default text above. */
  variants: VariantsSchema.optional(),
  image: z.string().url().max(500).optional(),
  /** Short id of a story: deep link to our own Story page (legal gate applies). */
  story: ShortId.optional(),
  /** Custom https URL (used when no story is chosen). */
  url: z.string().url().max(500).optional(),
  audience: AudienceSchema.prefault({}),
  /** ISO time in the future = scheduled send; omitted = send now. */
  sendAt: z.string().datetime().optional(),
  templateId: z.string().max(80).optional(),
});

const TemplateBody = z.object({
  name: z.string().trim().min(1).max(60),
  tier: z.enum(["breaking", "important", "digest"]).default("important"),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(240),
  variants: VariantsSchema.optional(),
});

const PAIR_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const pairingCode = () =>
  Array.from({ length: 6 }, () => PAIR_ALPHABET[randomInt(PAIR_ALPHABET.length)]).join("");

const dto = (deps: PushDeps, c: CampaignRow) => ({ ...c, delivery: campaignDelivery(deps, c.id) });

/** `/v1/admin/push/*`: Push Studio. Bearer ADA_ADMIN_TOKEN (the web console adds it behind its signed cookie + CSRF). */
const plugin: FastifyPluginAsyncZod<{ deps: () => PushDeps }> = async (app, opts) => {
  const deps = opts.deps;
  const P = "/v1/admin/push";
  const o = (
    summary: string,
    rateLimit: { max: number; timeWindow: string } = { max: 120, timeWindow: "1 minute" },
  ) => ({
    onRequest: requireAdmin,
    config: { rateLimit },
    schema: { tags: ["admin-push"], summary },
  });
  const audit = (
    req: Parameters<typeof actorOf>[0],
    action: string,
    subjectId: string | undefined,
    detail: unknown,
    reason?: string | null,
  ) =>
    logModeration(
      { db: app.ada, clock: systemClock },
      {
        actor: actorOf(req),
        action: `push.${action}`,
        subjectKind: "push",
        subjectId,
        reason: reason ?? null,
        detail: { ip: req.ip, ...(detail as object) },
      },
    );

  // ------------------------------------------------------------ overview
  app.get(`${P}/overview`, o("Push Studio dashboard"), async (req) => {
    const d = deps();
    const q = z.object({ hours: z.coerce.number().int().min(1).max(720).default(24) }).parse(req.query);
    const vapid = vapidFromEnv({
      ...process.env,
      VAPID_PUBLIC_KEY: app.config.VAPID_PUBLIC_KEY,
      VAPID_PRIVATE_KEY: app.config.VAPID_PRIVATE_KEY,
    });
    const recent = listCampaigns(d, { limit: 8 });
    const queue = listCampaigns(d, { state: "pending_approval", limit: 20 });
    const scheduled = listCampaigns(d, { state: "scheduled", limit: 20 });
    return {
      stats: dashboard(d, q.hours),
      pause: getPause(d),
      senders: {
        dryRun: !pushEnabled(d) && !webPushEnabled(d),
        pushFlag: (process.env.ADA_PUSH_ENABLED ?? "").length > 0,
        expo: pushEnabled(d),
        webpush: webPushEnabled(d),
        vapid: Boolean(vapid),
        expoToken: Boolean(app.config.EXPO_ACCESS_TOKEN ?? process.env.EXPO_ACCESS_TOKEN),
      },
      election: defaultIsElectionMode(d),
      testDevices: (
        app.ada.sqlite.prepare("SELECT COUNT(*) AS n FROM push_test_devices").get() as { n: number }
      ).n,
      queue: queue.map((c) => dto(d, c)),
      scheduled: scheduled.map((c) => dto(d, c)),
      recent: recent.map((c) => dto(d, c)),
      now: nowIso(systemClock.now()),
    };
  });

  // ------------------------------------------------------------ kill switch
  app.post(
    `${P}/pause`,
    {
      ...o("Kill switch: pause or resume every push"),
      schema: {
        tags: ["admin-push"],
        body: z.object({ paused: z.boolean(), reason: z.string().trim().max(200).optional() }),
      },
    },
    async (req) => {
      const b = req.body as { paused: boolean; reason?: string };
      const st = setPause({ db: app.ada, clock: systemClock }, b.paused, actorOf(req), b.reason ?? null);
      audit(req, b.paused ? "pause" : "resume", undefined, {}, b.reason ?? null);
      return st;
    },
  );

  // ------------------------------------------------------------ rules
  app.get(`${P}/rules`, o("Auto-push rules"), async () => ({
    rules: getRules(deps()),
    pause: getPause(deps()),
  }));
  app.put(
    `${P}/rules`,
    {
      ...o("Update auto-push rules (deep patch)"),
      schema: { tags: ["admin-push"], body: z.record(z.string(), z.unknown()) },
    },
    async (req) => {
      const before = getRules(deps());
      const next = updateRules({ db: app.ada, clock: systemClock }, req.body);
      audit(req, "rules.update", undefined, { before, after: next });
      return { rules: next };
    },
  );
  app.post(`${P}/rules/reset`, o("Reset rules to defaults"), async (req) => {
    const next = resetRules({ db: app.ada });
    audit(req, "rules.reset", undefined, {});
    return { rules: next };
  });
  app.get(`${P}/rules/schema`, o("Default rules (for the editor)"), async () => ({
    defaults: PushRulesSchema.parse({}),
  }));

  // ------------------------------------------------------------ explain a story
  app.get(
    `${P}/explain/:id`,
    { ...o("Why would / wouldn't this story be pushed?"), schema: { tags: ["admin-push"], params: IdParam } },
    async (req) => {
      const { id } = req.params as { id: string };
      const row = app.ada.sqlite.prepare("SELECT id FROM stories WHERE short_id = ? OR id = ?").get(id, id) as
        | { id: string }
        | undefined;
      if (!row) throw errors.notFound("Story not found");
      const d = deps();
      const info = loadStory(d, row.id);
      if (!info) throw errors.notFound("Story not found");
      const v = evaluateStory(d, info, getRules(d), defaultIsElectionMode(d));
      return {
        shortId: info.row.short_id,
        title: info.row.title,
        verdict: v,
        legal: legalGate(d, info),
        path: storyPath(info.row.slug, info.row.short_id),
        audience: v.tier ? estimateAudience(d, {}, v.tier) : null,
      };
    },
  );

  // ------------------------------------------------------------ campaigns
  app.get(
    `${P}/campaigns`,
    {
      ...o("History"),
      schema: {
        tags: ["admin-push"],
        querystring: z.object({
          state: z.string().max(30).optional(),
          kind: z.string().max(30).optional(),
          limit: z.coerce.number().int().min(1).max(200).default(50),
          before: z.string().max(40).optional(),
        }),
      },
    },
    async (req) => {
      const d = deps();
      const q = req.query as { state?: string; kind?: string; limit: number; before?: string };
      const items = listCampaigns(d, q).map((c) => dto(d, c));
      return { items, nextCursor: items.length === q.limit ? (items[items.length - 1]?.id ?? null) : null };
    },
  );
  app.get(
    `${P}/campaigns/:id`,
    { ...o("One campaign"), schema: { tags: ["admin-push"], params: IdParam } },
    async (req) => {
      const c = getCampaign(deps(), (req.params as { id: string }).id);
      if (!c) throw errors.notFound("Campaign not found");
      return dto(deps(), c);
    },
  );

  app.post(
    `${P}/audience/estimate`,
    {
      ...o("Who would receive this?"),
      schema: {
        tags: ["admin-push"],
        body: z.object({
          audience: AudienceSchema.prefault({}),
          tier: z.enum(["breaking", "important", "digest"]).default("important"),
        }),
      },
    },
    async (req) => {
      const b = req.body as {
        audience: z.infer<typeof AudienceSchema>;
        tier: "breaking" | "important" | "digest";
      };
      return estimateAudience(deps(), b.audience, b.tier);
    },
  );

  app.post(
    `${P}/campaigns`,
    { ...o("Compose and send or schedule", sendLimit), schema: { tags: ["admin-push"], body: ComposeBody } },
    async (req, reply) => {
      const b = req.body as z.infer<typeof ComposeBody>;
      const d = deps();
      let path: string | null = null;
      let storyId: string | null = null;
      if (b.story) {
        const row = app.ada.sqlite.prepare("SELECT id FROM stories WHERE short_id = ?").get(b.story) as
          | { id: string }
          | undefined;
        const info = row ? loadStory(d, row.id) : null;
        if (!info) throw errors.notFound("Story not found");
        const gate = legalGate(d, info);
        if (gate.length > 0 && b.audience.testOnly !== true)
          throw errors.blocked("This story cannot be pushed (content policy)", { reasons: gate });
        path = storyPath(info.row.slug, info.row.short_id);
        storyId = info.row.id;
      } else if (b.url) {
        if (!b.url.startsWith("https://")) throw errors.validation("Only https links are allowed");
      }
      const now = systemClock.now();
      const when = b.sendAt ? Date.parse(b.sendAt) : null;
      if (when !== null && when < now - 60_000) throw errors.validation("sendAt is in the past");
      const later = when !== null && when > now + 15_000;
      const c = createCampaign(d, {
        kind: "manual",
        tier: b.tier,
        storyId,
        title: b.title,
        body: b.body,
        variants: b.variants ?? null,
        image: b.image ?? null,
        path,
        url: b.url ?? null,
        audience: b.audience,
        state: "scheduled",
        scheduledAt: nowIso(later ? (when as number) : now),
        templateId: b.templateId ?? null,
        createdBy: actorOf(req),
      });
      if (!c) throw errors.internal("campaign not created");
      audit(req, later ? "schedule" : "send", c.id, {
        tier: b.tier,
        audience: b.audience,
        story: b.story ?? null,
        url: b.url ?? null,
        title: b.title,
        sendAt: later ? b.sendAt : null,
      });
      if (!later) {
        const r = await sendManualCampaign(d, c.id, actorOf(req));
        if (!r.ok) throw errors.conflict(`Not sent: ${r.reason}`);
      }
      return reply.status(201).send(dto(d, getCampaign(d, c.id) as CampaignRow));
    },
  );

  const decide = (kind: "approve" | "reject") => async (req: FastifyRequest) => {
    const { id } = req.params as { id: string };
    const reason = (req.body as { reason?: string } | undefined)?.reason;
    const r = await decideCampaign(deps(), id, kind, actorOf(req), reason);
    audit(req, kind, id, { ok: r.ok, why: r.reason ?? null }, reason ?? null);
    if (!r.ok) throw errors.conflict(`Cannot ${kind}: ${r.reason}`);
    return dto(deps(), getCampaign(deps(), id) as CampaignRow);
  };
  const decideSchema = {
    tags: ["admin-push"],
    params: IdParam,
    body: z.object({ reason: z.string().trim().max(200).optional() }).optional(),
  };
  app.post(
    `${P}/campaigns/:id/approve`,
    { ...o("Approve a pending push now", sendLimit), schema: decideSchema },
    decide("approve"),
  );
  app.post(
    `${P}/campaigns/:id/reject`,
    { ...o("Reject a pending push"), schema: decideSchema },
    decide("reject"),
  );
  app.post(
    `${P}/campaigns/:id/cancel`,
    { ...o("Cancel a scheduled push"), schema: { tags: ["admin-push"], params: IdParam } },
    async (req) => {
      const { id } = req.params as { id: string };
      const ok = transition(
        { db: app.ada, clock: systemClock },
        id,
        ["scheduled", "pending_approval"],
        "cancelled",
        {
          decidedBy: actorOf(req),
          reason: "cancelled",
        },
      );
      audit(req, "cancel", id, { ok });
      if (!ok) throw errors.conflict("Only scheduled or pending pushes can be cancelled");
      return dto(deps(), getCampaign(deps(), id) as CampaignRow);
    },
  );

  // ------------------------------------------------------------ test devices ("send test to me")
  app.get(`${P}/test-devices`, o("Registered test devices"), async () => {
    const rows = app.ada.sqlite
      .prepare(
        `SELECT t.device_id, t.label, t.created_at, d.platform, d.locale,
                (SELECT COUNT(*) FROM push_tokens k WHERE k.device_id = t.device_id AND k.active = 1) AS tokens
         FROM push_test_devices t JOIN devices d ON d.id = t.device_id ORDER BY t.created_at DESC`,
      )
      .all() as {
      device_id: string;
      label: string;
      created_at: string;
      platform: string;
      locale: string;
      tokens: number;
    }[];
    return {
      items: rows.map((r) => ({
        deviceId: r.device_id,
        label: r.label,
        createdAt: r.created_at,
        platform: r.platform,
        locale: r.locale,
        tokens: r.tokens,
      })),
    };
  });
  app.post(
    `${P}/test-devices/pairing`,
    {
      ...o("Create a pairing code to type into the app"),
      schema: {
        tags: ["admin-push"],
        body: z.object({ label: z.string().trim().min(1).max(40).default("Test cihazı") }).optional(),
      },
    },
    async (req) => {
      const label = (req.body as { label?: string } | undefined)?.label ?? "Test cihazı";
      const now = systemClock.now();
      const code = pairingCode();
      app.ada.sqlite.prepare("DELETE FROM push_pairing_codes WHERE expires_at < ?").run(nowIso(now));
      app.ada.sqlite
        .prepare(
          "INSERT INTO push_pairing_codes (code, label, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
        )
        .run(code, label, actorOf(req), nowIso(now), nowIso(now + 10 * 60_000));
      audit(req, "pairing.create", undefined, { label });
      return { code, label, expiresAt: nowIso(now + 10 * 60_000) };
    },
  );
  app.delete(
    `${P}/test-devices/:id`,
    { ...o("Remove a test device"), schema: { tags: ["admin-push"], params: IdParam } },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const n = app.ada.sqlite.prepare("DELETE FROM push_test_devices WHERE device_id = ?").run(id).changes;
      audit(req, "test-device.remove", id, { removed: n });
      return reply.status(n ? 204 : 404).send();
    },
  );
  app.post(
    `${P}/test`,
    {
      ...o("Send a test push to the registered test devices", sendLimit),
      schema: {
        tags: ["admin-push"],
        body: z.object({
          title: z.string().trim().min(1).max(80),
          body: z.string().trim().min(1).max(240),
          tier: z.enum(["breaking", "important", "digest"]).default("breaking"),
          story: ShortId.optional(),
          url: z.string().url().max(500).optional(),
          deviceId: z.string().max(80).optional(),
        }),
      },
    },
    async (req) => {
      const b = req.body as {
        title: string;
        body: string;
        tier: "breaking" | "important" | "digest";
        story?: string;
        url?: string;
        deviceId?: string;
      };
      const d = deps();
      const testers = loadRecipients(d).filter((r) => r.test && (!b.deviceId || r.deviceId === b.deviceId));
      if (testers.length === 0)
        throw errors.conflict("No test device registered: create a pairing code first");
      let path: string | null = null;
      let storyId: string | null = null;
      if (b.story) {
        const row = app.ada.sqlite.prepare("SELECT id FROM stories WHERE short_id = ?").get(b.story) as
          | { id: string }
          | undefined;
        const info = row ? loadStory(d, row.id) : null;
        if (info) {
          path = storyPath(info.row.slug, info.row.short_id);
          storyId = info.row.id;
        }
      }
      const c = createCampaign(d, {
        kind: "manual",
        tier: b.tier,
        storyId,
        title: b.title,
        body: b.body,
        path,
        url: b.url ?? null,
        audience: { testOnly: true, ...(b.deviceId ? { deviceIds: [b.deviceId] } : {}) },
        state: "scheduled",
        scheduledAt: nowIso(systemClock.now()),
        reason: "test",
        createdBy: actorOf(req),
      });
      if (!c) throw errors.internal("campaign not created");
      audit(req, "test", c.id, { devices: testers.length });
      const r = await sendManualCampaign(d, c.id, actorOf(req));
      if (!r.ok) throw errors.conflict(`Not sent: ${r.reason}`);
      return { campaignId: c.id, devices: new Set(testers.map((t) => t.deviceId)).size, result: r.result };
    },
  );

  // ------------------------------------------------------------ templates
  type TemplateRow = {
    id: string;
    name: string;
    data: string;
    created_by: string;
    created_at: string;
    updated_at: string;
  };
  const tpl = (r: TemplateRow) => ({
    id: r.id,
    name: r.name,
    ...(JSON.parse(r.data) as object),
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  });
  app.get(`${P}/templates`, o("Templates"), async () => ({
    items: (app.ada.sqlite.prepare("SELECT * FROM push_templates ORDER BY name").all() as TemplateRow[]).map(
      tpl,
    ),
  }));
  app.post(
    `${P}/templates`,
    { ...o("Create a template"), schema: { tags: ["admin-push"], body: TemplateBody } },
    async (req, reply) => {
      const b = req.body as z.infer<typeof TemplateBody>;
      const now = nowIso(systemClock.now());
      const id = newId(systemClock.now());
      const { name, ...data } = b;
      app.ada.sqlite
        .prepare(
          "INSERT INTO push_templates (id, name, data, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .run(id, name, JSON.stringify(data), actorOf(req), now, now);
      audit(req, "template.create", id, { name });
      return reply
        .status(201)
        .send(
          tpl(app.ada.sqlite.prepare("SELECT * FROM push_templates WHERE id = ?").get(id) as TemplateRow),
        );
    },
  );
  app.put(
    `${P}/templates/:id`,
    { ...o("Update a template"), schema: { tags: ["admin-push"], params: IdParam, body: TemplateBody } },
    async (req) => {
      const { id } = req.params as { id: string };
      const { name, ...data } = req.body as z.infer<typeof TemplateBody>;
      const n = app.ada.sqlite
        .prepare("UPDATE push_templates SET name = ?, data = ?, updated_at = ? WHERE id = ?")
        .run(name, JSON.stringify(data), nowIso(systemClock.now()), id).changes;
      if (!n) throw errors.notFound("Template not found");
      audit(req, "template.update", id, { name });
      return tpl(app.ada.sqlite.prepare("SELECT * FROM push_templates WHERE id = ?").get(id) as TemplateRow);
    },
  );
  app.delete(
    `${P}/templates/:id`,
    { ...o("Delete a template"), schema: { tags: ["admin-push"], params: IdParam } },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const n = app.ada.sqlite.prepare("DELETE FROM push_templates WHERE id = ?").run(id).changes;
      audit(req, "template.delete", id, { removed: n });
      return reply.status(n ? 204 : 404).send();
    },
  );

  // ------------------------------------------------------------ audit log
  app.get(
    `${P}/audit`,
    {
      ...o("Who changed or sent what"),
      schema: {
        tags: ["admin-push"],
        querystring: z.object({ limit: z.coerce.number().int().min(1).max(200).default(50) }),
      },
    },
    async (req) => {
      const { limit } = req.query as { limit: number };
      const rows = app.ada.sqlite
        .prepare(
          "SELECT id, at, actor, action, subject_id, reason, detail FROM moderation_log WHERE subject_kind = 'push' ORDER BY seq DESC LIMIT ?",
        )
        .all(limit) as {
        id: string;
        at: string;
        actor: string;
        action: string;
        subject_id: string | null;
        reason: string | null;
        detail: string | null;
      }[];
      return {
        items: rows.map((r) => ({
          id: r.id,
          at: r.at,
          actor: r.actor,
          action: r.action,
          subjectId: r.subject_id,
          reason: r.reason,
          detail: r.detail ? (JSON.parse(r.detail) as unknown) : null,
        })),
      };
    },
  );
};

export default plugin;
