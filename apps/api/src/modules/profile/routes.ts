import {
  BookmarkInputSchema,
  BookmarkSchema,
  DeviceCreatedSchema,
  DeviceCreateSchema,
  DeviceExportSchema,
  FOLLOW_KINDS,
  FollowInputSchema,
  FollowSchema,
  HistoryEntrySchema,
  HistoryInputSchema,
  LIMITS,
  ListQueryDeviceSchema,
  MuteInputSchema,
  MuteSchema,
  PrefsSchema,
  ProfileSchema,
  PushTokenInputSchema,
} from "@ada/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { errors, toErrorBody } from "../../lib/errors";
import { rateLimitRoute } from "../../lib/rate-limit";
import { type Clock, systemClock } from "../../lib/time";
import { dataOwnerId } from "../accounts/link";
import {
  addBookmark,
  addFollow,
  addHistory,
  addMute,
  clearHistory,
  createDevice,
  type Deps,
  type DeviceRow,
  deleteDevice,
  exportDevice,
  getProfile,
  listBookmarks,
  listFollows,
  listHistory,
  listMutes,
  patchPrefs,
  removeBookmark,
  removeFollow,
  removeMute,
  removePushTokens,
  resolveDevice,
  setPushToken,
} from "./service";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
/** Deep-partial prefs patch (the contract's PrefsPatchSchema would re-apply defaults to nested `push`). */
export const PrefsPatchBody = z
  .object({
    region: PrefsSchema.shape.region.removeDefault(),
    district: PrefsSchema.shape.district.removeDefault(),
    locale: PrefsSchema.shape.locale.removeDefault(),
    theme: PrefsSchema.shape.theme.removeDefault(),
    amoled: z.boolean(),
    textSize: z.number().int().min(0).max(3),
    headlineMode: z.enum(["neutral", "original"]),
    analyticsOptOut: z.boolean(),
    push: z
      .object({
        breaking: z.boolean(),
        digest: z.boolean(),
        districtAlerts: z.boolean(),
        maxPerDay: z.number().int().min(1).max(LIMITS.maxPushPerDay),
        quietHours: z.object({ enabled: z.boolean(), from: hhmm, to: hhmm }).partial(),
      })
      .partial(),
  })
  .partial();

const ownerParams = z.object({ kind: z.enum(FOLLOW_KINDS), ref: z.string().min(1).max(64) });
const muteParams = z.object({ kind: z.enum(["source", "topic"]), ref: z.string().min(1).max(64) });
const itemParams = z.object({
  subject: z.enum(["story", "article"]),
  shortId: z.string().regex(/^[0-9a-z]{8}$/),
});
const Items = <T extends z.ZodType>(t: T) => z.object({ items: z.array(t) });
const Page = <T extends z.ZodType>(t: T) =>
  z.object({ items: z.array(t), nextCursor: z.string().nullable() });

export interface ProfileRoutesOptions {
  /** Injected in tests; defaults to the system clock. */
  clock?: Clock;
}

const plugin: FastifyPluginAsyncZod<ProfileRoutesOptions> = async (app, opts) => {
  const clock = opts.clock ?? systemClock;
  const deps = (): Deps => ({ db: app.ada, config: app.config, clock, log: app.log });

  // Module-local error envelope ({ error: { code, message } }); AppError carries its own status.
  app.setErrorHandler((err: unknown, req: FastifyRequest, reply: FastifyReply) => {
    const { status, body } = toErrorBody(err, req.id);
    if (status >= 500) req.log.error({ err }, "profile request failed");
    return reply.status(status).send(body);
  });
  // Everything here depends on a bearer: never cacheable by shared caches.
  app.addHook("onSend", async (_req, reply, payload) => {
    void reply.header("cache-control", "private, no-store");
    void reply.header("vary", "Authorization");
    return payload;
  });

  const auth = (req: FastifyRequest): DeviceRow => {
    const d = resolveDevice(deps(), req.headers.authorization);
    if (!d) throw errors.unauthorized("Device token required");
    return d;
  };

  /** The device that owns saves / follows / mutes / history: itself, or the account's home when signed in. */
  const owner = (req: FastifyRequest): string => dataOwnerId(app.ada.sqlite, auth(req).id);

  app.post(
    "/v1/devices",
    {
      ...rateLimitRoute("auth"),
      schema: {
        tags: ["devices"],
        summary: "Create an anonymous device profile (lazy; the token is returned once)",
        body: DeviceCreateSchema,
        response: { 201: DeviceCreatedSchema },
      },
    },
    async (req, reply) => reply.status(201).send(createDevice(deps(), req.body)),
  );

  app.get(
    "/v1/devices/me",
    { schema: { tags: ["devices"], summary: "Own profile", response: { 200: ProfileSchema } } },
    async (req) => getProfile(deps(), auth(req)),
  );

  app.patch(
    "/v1/devices/me",
    {
      schema: {
        tags: ["devices"],
        summary: "Patch preferences",
        body: PrefsPatchBody,
        response: { 200: PrefsSchema },
      },
    },
    async (req) => patchPrefs(deps(), auth(req), req.body),
  );

  app.delete(
    "/v1/devices/me",
    { schema: { tags: ["devices"], summary: "Delete this profile and everything attached to it" } },
    async (req, reply) => {
      deleteDevice(deps(), auth(req).id);
      return reply.status(204).send();
    },
  );

  app.get(
    "/v1/devices/me/export",
    {
      schema: {
        tags: ["devices"],
        summary: "Data export (ada.export.v1)",
        response: { 200: DeviceExportSchema },
      },
    },
    async (req) => exportDevice(deps(), auth(req).id),
  );

  // follows
  app.get(
    "/v1/devices/me/follows",
    { schema: { tags: ["devices"], response: { 200: Items(FollowSchema) } } },
    async (req) => ({ items: listFollows(deps(), owner(req)) }),
  );
  app.put(
    "/v1/devices/me/follows",
    { schema: { tags: ["devices"], body: FollowInputSchema, response: { 200: FollowSchema } } },
    async (req) => addFollow(deps(), owner(req), req.body.kind, req.body.ref),
  );
  app.delete(
    "/v1/devices/me/follows/:kind/:ref",
    { schema: { tags: ["devices"], params: ownerParams } },
    async (req, reply) => {
      removeFollow(deps(), owner(req), req.params.kind, req.params.ref);
      return reply.status(204).send();
    },
  );

  // mutes
  app.get(
    "/v1/devices/me/mutes",
    { schema: { tags: ["devices"], response: { 200: Items(MuteSchema) } } },
    async (req) => ({ items: listMutes(deps(), owner(req)) }),
  );
  app.put(
    "/v1/devices/me/mutes",
    { schema: { tags: ["devices"], body: MuteInputSchema, response: { 200: MuteSchema } } },
    async (req) => addMute(deps(), owner(req), req.body.kind, req.body.ref),
  );
  app.delete(
    "/v1/devices/me/mutes/:kind/:ref",
    { schema: { tags: ["devices"], params: muteParams } },
    async (req, reply) => {
      removeMute(deps(), owner(req), req.params.kind, req.params.ref);
      return reply.status(204).send();
    },
  );

  // bookmarks
  app.get(
    "/v1/devices/me/bookmarks",
    {
      schema: {
        tags: ["devices"],
        querystring: ListQueryDeviceSchema,
        response: { 200: Page(BookmarkSchema) },
      },
    },
    async (req) => listBookmarks(deps(), owner(req), req.query),
  );
  app.put(
    "/v1/devices/me/bookmarks",
    { schema: { tags: ["devices"], body: BookmarkInputSchema, response: { 200: BookmarkSchema } } },
    async (req) => addBookmark(deps(), owner(req), req.body.subject, req.body.shortId),
  );
  app.delete(
    "/v1/devices/me/bookmarks/:subject/:shortId",
    { schema: { tags: ["devices"], params: itemParams } },
    async (req, reply) => {
      removeBookmark(deps(), owner(req), req.params.subject, req.params.shortId);
      return reply.status(204).send();
    },
  );

  // history
  app.get(
    "/v1/devices/me/history",
    {
      schema: {
        tags: ["devices"],
        querystring: ListQueryDeviceSchema,
        response: { 200: Page(HistoryEntrySchema) },
      },
    },
    async (req) => listHistory(deps(), owner(req), req.query),
  );
  app.post(
    "/v1/devices/me/history",
    { schema: { tags: ["devices"], body: HistoryInputSchema } },
    async (req, reply) => {
      addHistory(deps(), owner(req), req.body.subject, req.body.shortId);
      return reply.status(204).send();
    },
  );
  app.delete("/v1/devices/me/history", { schema: { tags: ["devices"] } }, async (req, reply) => {
    clearHistory(deps(), owner(req));
    return reply.status(204).send();
  });

  // push token
  app.put(
    "/v1/devices/me/push-token",
    { schema: { tags: ["devices"], body: PushTokenInputSchema } },
    async (req, reply) => {
      setPushToken(deps(), auth(req).id, req.body);
      return reply.status(204).send();
    },
  );
  app.delete("/v1/devices/me/push-token", { schema: { tags: ["devices"] } }, async (req, reply) => {
    removePushTokens(deps(), auth(req).id);
    return reply.status(204).send();
  });
};

export default plugin;
