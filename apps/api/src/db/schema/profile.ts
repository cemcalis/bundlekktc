import type { Prefs } from "@ada/shared";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { bool, createdAt, json, pk } from "./_helpers";

/**
 * Anonymous device profile, created lazily (first personalization or push opt-in). Only the SHA-256
 * of the bearer token is stored. Retention: 12 months inactive => purge (RETENTION_DAYS.inactiveProfile).
 * No analytics id here: analytics uses a separate rotating id and never joins to this table.
 */
export const devices = sqliteTable(
  "devices",
  {
    id: pk(),
    tokenHash: text("token_hash").notNull(),
    platform: text("platform").notNull(),
    locale: text("locale").notNull().default("tr"),
    appVersion: text("app_version"),
    prefs: json<Prefs>("prefs").notNull(),
    createdAt: createdAt(),
    lastSeenAt: text("last_seen_at").notNull(),
  },
  (t) => [uniqueIndex("devices_token_idx").on(t.tokenHash), index("devices_seen_idx").on(t.lastSeenAt)],
);

const deviceRef = () =>
  text("device_id")
    .notNull()
    .references(() => devices.id, { onDelete: "cascade" });

export const follows = sqliteTable(
  "follows",
  { deviceId: deviceRef(), kind: text("kind").notNull(), ref: text("ref").notNull(), createdAt: createdAt() },
  (t) => [primaryKey({ columns: [t.deviceId, t.kind, t.ref] }), index("follows_ref_idx").on(t.kind, t.ref)],
);

export const mutes = sqliteTable(
  "mutes",
  { deviceId: deviceRef(), kind: text("kind").notNull(), ref: text("ref").notNull(), createdAt: createdAt() },
  (t) => [primaryKey({ columns: [t.deviceId, t.kind, t.ref] })],
);

/** Bookmarks keep a snippet snapshot only; the item may be purged after 90 days (CONTENT-POLICY §3). */
export const bookmarks = sqliteTable(
  "bookmarks",
  {
    deviceId: deviceRef(),
    subject: text("subject").notNull(),
    shortId: text("short_id").notNull(),
    snapshot: json<{ path: string; headline: string; excerpt: string; sourceName: string }>(
      "snapshot",
    ).notNull(),
    savedAt: text("saved_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.deviceId, t.subject, t.shortId] }),
    index("bookmarks_saved_idx").on(t.deviceId, t.savedAt),
  ],
);

export const history = sqliteTable(
  "history",
  {
    deviceId: deviceRef(),
    subject: text("subject").notNull(),
    shortId: text("short_id").notNull(),
    readAt: text("read_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.deviceId, t.subject, t.shortId] }),
    index("history_read_idx").on(t.deviceId, t.readAt),
  ],
);

/** Push endpoints. Retention 60 days without a successful delivery or refresh. */
export const pushTokens = sqliteTable(
  "push_tokens",
  {
    id: pk(),
    deviceId: deviceRef(),
    /** expo | webpush */
    kind: text("kind").notNull(),
    platform: text("platform").notNull(),
    token: text("token").notNull(),
    subscription: json<{ endpoint: string; keys: { p256dh: string; auth: string } }>("subscription"),
    failures: integer("failures").notNull().default(0),
    active: bool("active").notNull().default(true),
    createdAt: createdAt(),
    lastSeenAt: text("last_seen_at").notNull(),
    lastOkAt: text("last_ok_at"),
  },
  (t) => [uniqueIndex("push_tokens_token_idx").on(t.token), index("push_tokens_device_idx").on(t.deviceId)],
);

/** One row per push attempt. Counted per device and KKTC civil day for the 3/day cap. */
export const notificationLog = sqliteTable(
  "notification_log",
  {
    id: pk(),
    /** breaking | digest | district | test */
    kind: text("kind").notNull(),
    storyId: text("story_id"),
    deviceId: text("device_id"),
    pushTokenId: text("push_token_id"),
    /** Replaces an earlier push about the same story instead of adding one. */
    collapseKey: text("collapse_key"),
    /** KKTC civil date YYYY-MM-DD at send time (quiet hours and caps are local). */
    localDay: text("local_day").notNull(),
    /** queued | sent | failed | dry_run | skipped_quiet | skipped_cap | skipped_policy */
    status: text("status").notNull(),
    error: text("error"),
    sentAt: text("sent_at").notNull(),
  },
  (t) => [
    index("notification_log_device_day_idx").on(t.deviceId, t.localDay, t.status),
    index("notification_log_story_idx").on(t.storyId),
  ],
);
