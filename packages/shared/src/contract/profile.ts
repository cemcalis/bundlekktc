import { z } from "zod";
import { LIMITS } from "../constants";
import {
  DistrictIdSchema,
  IsoDateTimeSchema,
  LocaleSchema,
  RegionSchema,
  ShortIdSchema,
  SlugSchema,
  SourceIdSchema,
} from "./common";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const PrefsSchema = z.object({
  region: RegionSchema.default("kktc"),
  district: DistrictIdSchema.nullable().default(null),
  locale: LocaleSchema.default("tr"),
  theme: z.enum(["system", "light", "dark"]).default("system"),
  /** Pure-black surfaces on OLED (mobile). */
  amoled: z.boolean().default(false),
  textSize: z.number().int().min(0).max(3).default(1),
  headlineMode: z.enum(["neutral", "original"]).default("neutral"),
  analyticsOptOut: z.boolean().default(false),
  push: z
    .object({
      breaking: z.boolean().default(false),
      digest: z.boolean().default(false),
      districtAlerts: z.boolean().default(false),
      maxPerDay: z.number().int().min(1).max(LIMITS.maxPushPerDay).default(LIMITS.maxPushPerDay),
      quietHours: z
        .object({
          enabled: z.boolean().default(true),
          from: hhmm.default("23:00"),
          to: hhmm.default("07:00"),
        })
        .default({ enabled: true, from: "23:00", to: "07:00" }),
    })
    .default({
      breaking: false,
      digest: false,
      districtAlerts: false,
      maxPerDay: LIMITS.maxPushPerDay,
      quietHours: { enabled: true, from: "23:00", to: "07:00" },
    }),
});
export type Prefs = z.infer<typeof PrefsSchema>;
export const PrefsPatchSchema = PrefsSchema.partial();

export const PlatformSchema = z.enum(["ios", "android", "web"]);

/** Lazy creation: the client calls this only on first personalization or push opt-in. */
export const DeviceCreateSchema = z.object({
  platform: PlatformSchema,
  locale: LocaleSchema.default("tr"),
  appVersion: z.string().max(32).optional(),
});
export type DeviceCreate = z.infer<typeof DeviceCreateSchema>;

export const DeviceCreatedSchema = z.object({
  deviceId: z.string(),
  /** Secret bearer token; shown exactly once, only its hash is stored. */
  token: z.string(),
  createdAt: IsoDateTimeSchema,
  prefs: PrefsSchema,
});
export type DeviceCreated = z.infer<typeof DeviceCreatedSchema>;

export const FOLLOW_KINDS = ["source", "topic", "district", "category", "author"] as const;
export const FollowSchema = z.object({
  kind: z.enum(FOLLOW_KINDS),
  ref: z.string().min(1).max(64),
  createdAt: IsoDateTimeSchema,
});
export const FollowInputSchema = FollowSchema.pick({ kind: true, ref: true });
export type Follow = z.infer<typeof FollowSchema>;

export const MuteSchema = z.object({
  kind: z.enum(["source", "topic", "author"]),
  ref: z.string().min(1).max(64),
  createdAt: IsoDateTimeSchema,
});
export const MuteInputSchema = MuteSchema.pick({ kind: true, ref: true });
export type Mute = z.infer<typeof MuteSchema>;

/** Bookmarks keep the snippet only (CONTENT-POLICY §3 caching). */
export const BookmarkSchema = z.object({
  subject: z.enum(["story", "article"]),
  shortId: ShortIdSchema,
  path: z.string().startsWith("/"),
  headline: z.string(),
  excerpt: z.string(),
  sourceName: z.string(),
  savedAt: IsoDateTimeSchema,
});
export const BookmarkInputSchema = BookmarkSchema.pick({ subject: true, shortId: true });
export type Bookmark = z.infer<typeof BookmarkSchema>;

export const HistoryEntrySchema = z.object({
  subject: z.enum(["story", "article"]),
  shortId: ShortIdSchema,
  readAt: IsoDateTimeSchema,
});
export const HistoryInputSchema = HistoryEntrySchema.pick({ subject: true, shortId: true });
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;

export const PushTokenInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("expo"),
    token: z.string().min(10).max(255),
    platform: z.enum(["ios", "android"]),
  }),
  z.object({
    kind: z.literal("webpush"),
    platform: z.literal("web"),
    token: z.string().max(2048),
    subscription: z.object({
      endpoint: z.string().url(),
      keys: z.object({ p256dh: z.string(), auth: z.string() }),
    }),
  }),
]);
export type PushTokenInput = z.infer<typeof PushTokenInputSchema>;

export const ProfileSchema = z.object({
  deviceId: z.string(),
  createdAt: IsoDateTimeSchema,
  lastSeenAt: IsoDateTimeSchema,
  prefs: PrefsSchema,
  follows: z.array(FollowSchema).max(LIMITS.followsMax),
  mutes: z.array(MuteSchema).max(LIMITS.mutesMax),
  counts: z.object({ bookmarks: z.number().int(), history: z.number().int(), pushTokens: z.number().int() }),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const ListQueryDeviceSchema = z.object({
  cursor: z.string().max(256).optional(),
  limit: z.coerce.number().int().min(1).max(LIMITS.pageMax).default(LIMITS.pageDefault),
});

/** `GET /v1/devices/me/export` (KVKK/GDPR portability). Tokens are redacted. */
export const DeviceExportSchema = z.object({
  schema: z.literal("ada.export.v1"),
  exportedAt: IsoDateTimeSchema,
  device: z.object({
    deviceId: z.string(),
    platform: PlatformSchema,
    createdAt: IsoDateTimeSchema,
    lastSeenAt: IsoDateTimeSchema,
    appVersion: z.string().nullable(),
  }),
  prefs: PrefsSchema,
  follows: z.array(FollowSchema),
  mutes: z.array(MuteSchema),
  bookmarks: z.array(BookmarkSchema),
  history: z.array(HistoryEntrySchema),
  pushTokens: z.array(
    z.object({
      kind: z.string(),
      platform: PlatformSchema,
      createdAt: IsoDateTimeSchema,
      tokenSuffix: z.string(),
    }),
  ),
});
export type DeviceExport = z.infer<typeof DeviceExportSchema>;

export const SlugOrIdParamSchema = z.object({ ref: z.union([SourceIdSchema, SlugSchema]) });
