import { index, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { bool, createdAt, json, pk, updatedAt } from "./_helpers";

/** Local sponsors ("Sponsorlu"), off by default (BRIEF §4 P1). */
export const sponsors = sqliteTable(
  "sponsors",
  {
    id: pk(),
    name: text("name").notNull(),
    targetUrl: text("target_url").notNull(),
    /** feed-card | story-footer | rehber | digest */
    placement: text("placement").notNull(),
    label: text("label").notNull().default("Sponsorlu"),
    creative: json<{ headline: string; body?: string; imagePath?: string }>("creative").notNull(),
    startsAt: text("starts_at"),
    endsAt: text("ends_at"),
    active: bool("active").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sponsors_active_idx").on(t.active, t.placement)],
);

/** Admin cookie sessions (web login with ADA_ADMIN_TOKEN). Only the hash of the session id is stored. */
export const adminSessions = sqliteTable(
  "admin_sessions",
  {
    id: pk(),
    tokenHash: text("token_hash").notNull(),
    csrfHash: text("csrf_hash").notNull(),
    createdAt: createdAt(),
    expiresAt: text("expires_at").notNull(),
    lastUsedAt: text("last_used_at"),
    uaClass: text("ua_class"),
    revokedAt: text("revoked_at"),
  },
  (t) => [index("admin_sessions_token_idx").on(t.tokenHash), index("admin_sessions_exp_idx").on(t.expiresAt)],
);

/** Key/value settings (feature flags, election mode override, cursors, last-run markers). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: json<unknown>("value").notNull(),
  updatedAt: updatedAt(),
});
