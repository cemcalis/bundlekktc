import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { nowIso } from "../../db/util";
import { errors } from "../../lib/errors";
import { rateLimitRoute } from "../../lib/rate-limit";
import { type DeviceRow, resolveDevice } from "../profile/service";
import {
  getPushSettings,
  PushSettingsPatchSchema,
  PushSettingsSchema,
  updatePushSettings,
} from "./device-settings";
import { deleteInbox, listInbox, markRead, recordOpen, unreadCount } from "./inbox";
import type { PushDeps } from "./service";

const InboxItemSchema = z.object({
  id: z.string(),
  tier: z.string(),
  title: z.string(),
  body: z.string(),
  image: z.string().nullable(),
  path: z.string().nullable(),
  shortId: z.string().nullable(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
  pushed: z.boolean(),
  suppressed: z.string().nullable(),
});

/** Device side (bearer = anonymous device token): notification settings, inbox, open beacon, test-device pairing. */
const plugin: FastifyPluginAsyncZod<{ deps: () => PushDeps }> = async (app, opts) => {
  const deps = opts.deps;
  app.addHook("onSend", async (req, reply, payload) => {
    if (req.url.startsWith("/v1/push/web-key")) return payload;
    void reply.header("cache-control", "private, no-store");
    void reply.header("vary", "Authorization");
    return payload;
  });
  const auth = (req: FastifyRequest): DeviceRow => {
    const d = resolveDevice(deps(), req.headers.authorization);
    if (!d) throw errors.unauthorized("Device token required");
    return d;
  };

  app.get(
    "/v1/push/settings",
    {
      schema: {
        tags: ["push"],
        summary: "Notification settings in plain language",
        response: { 200: PushSettingsSchema },
      },
    },
    async (req) => getPushSettings(deps(), auth(req)),
  );
  app.put(
    "/v1/push/settings",
    {
      ...rateLimitRoute("write"),
      schema: {
        tags: ["push"],
        summary: "Update notification settings (partial)",
        body: PushSettingsPatchSchema,
        response: { 200: PushSettingsSchema },
      },
    },
    async (req) => updatePushSettings(deps(), auth(req), req.body as z.infer<typeof PushSettingsPatchSchema>),
  );

  app.get(
    "/v1/push/inbox",
    {
      schema: {
        tags: ["push"],
        summary: "Notification inbox (newest first)",
        querystring: z.object({
          limit: z.coerce.number().int().min(1).max(100).default(30),
          cursor: z.string().max(80).optional(),
        }),
        response: {
          200: z.object({
            items: z.array(InboxItemSchema),
            unread: z.number().int(),
            nextCursor: z.string().nullable(),
          }),
        },
      },
    },
    async (req) => {
      const q = req.query as { limit: number; cursor?: string };
      return listInbox(deps(), auth(req).id, { limit: q.limit, ...(q.cursor ? { before: q.cursor } : {}) });
    },
  );
  app.get(
    "/v1/push/inbox/unread",
    {
      schema: {
        tags: ["push"],
        summary: "Unread count (badge)",
        response: { 200: z.object({ unread: z.number().int() }) },
      },
    },
    async (req) => ({ unread: unreadCount(deps(), auth(req).id) }),
  );
  app.post(
    "/v1/push/inbox/read",
    {
      ...rateLimitRoute("write"),
      schema: {
        tags: ["push"],
        summary: "Mark one item (id) or everything as read",
        body: z.object({ id: z.string().min(1).max(40).optional() }).optional(),
        response: { 200: z.object({ unread: z.number().int() }) },
      },
    },
    async (req) => ({
      unread: markRead(deps(), auth(req).id, (req.body as { id?: string } | undefined)?.id ?? null),
    }),
  );
  app.delete(
    "/v1/push/inbox",
    {
      ...rateLimitRoute("write"),
      schema: {
        tags: ["push"],
        summary: "Delete one item (?id=) or the whole inbox",
        querystring: z.object({ id: z.string().min(1).max(40).optional() }),
        response: { 200: z.object({ unread: z.number().int() }) },
      },
    },
    async (req) => ({ unread: deleteInbox(deps(), auth(req).id, (req.query as { id?: string }).id ?? null) }),
  );

  // Open beacon: the unguessable token inside the push payload proves the tap (no bearer: the service worker has none).
  app.post(
    "/v1/push/opened",
    {
      ...rateLimitRoute("write"),
      schema: {
        tags: ["push"],
        summary: "A notification was tapped",
        body: z.object({ token: z.string().regex(/^[0-9a-f]{24}$/) }),
        response: { 204: z.null() },
      },
    },
    async (req, reply) => {
      recordOpen(deps(), (req.body as { token: string }).token);
      return reply.status(204).send(null);
    },
  );

  // Pairing: the admin shows a code in Push Studio, the tester types it into the app (notification settings).
  app.post(
    "/v1/push/pair",
    {
      ...rateLimitRoute("auth"),
      schema: {
        tags: ["push"],
        summary: "Register this device as a test device with an admin pairing code",
        body: z.object({
          code: z
            .string()
            .trim()
            .toUpperCase()
            .regex(/^[A-Z0-9]{6}$/),
        }),
        response: { 200: z.object({ ok: z.literal(true), label: z.string() }) },
      },
    },
    async (req) => {
      const d = auth(req);
      const code = (req.body as { code: string }).code;
      const now = deps().clock.now();
      const row = deps()
        .db.sqlite.prepare("SELECT label, created_by, expires_at FROM push_pairing_codes WHERE code = ?")
        .get(code) as { label: string; created_by: string; expires_at: string } | undefined;
      if (!row || row.expires_at < nowIso(now)) throw errors.notFound("Code not found or expired");
      deps().db.sqlite.transaction(() => {
        deps().db.sqlite.prepare("DELETE FROM push_pairing_codes WHERE code = ?").run(code);
        deps()
          .db.sqlite.prepare(
            `INSERT INTO push_test_devices (device_id, label, created_by, created_at) VALUES (?, ?, ?, ?)
             ON CONFLICT(device_id) DO UPDATE SET label = excluded.label`,
          )
          .run(d.id, row.label, row.created_by, nowIso(now));
      })();
      return { ok: true as const, label: row.label };
    },
  );
  app.delete(
    "/v1/push/pair",
    {
      ...rateLimitRoute("write"),
      schema: { tags: ["push"], summary: "Leave the test devices list", response: { 204: z.null() } },
    },
    async (req, reply) => {
      deps().db.sqlite.prepare("DELETE FROM push_test_devices WHERE device_id = ?").run(auth(req).id);
      return reply.status(204).send(null);
    },
  );
};

export default plugin;
