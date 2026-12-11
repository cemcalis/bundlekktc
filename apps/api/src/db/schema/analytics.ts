import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { createdAt, json, pk } from "./_helpers";

/**
 * Raw events, retained <= 90 days. `actorHash` = sha256(analyticsId + daily salt): it cannot be
 * joined across days nor to a device token. No IP, no user text.
 */
export const analyticsEventsRaw = sqliteTable(
  "analytics_events_raw",
  {
    id: pk(),
    day: text("day").notNull(),
    at: text("at").notNull(),
    actorHash: text("actor_hash").notNull(),
    sessionHash: text("session_hash").notNull(),
    name: text("name").notNull(),
    platform: text("platform").notNull(),
    appVersion: text("app_version"),
    props: json<Record<string, string | number | boolean>>("props"),
    createdAt: createdAt(),
  },
  (t) => [
    index("analytics_raw_day_idx").on(t.day, t.name),
    index("analytics_raw_created_idx").on(t.createdAt),
  ],
);

/** Daily aggregates kept indefinitely: (day, metric, dimKind, dimValue, channel) -> count. */
export const analyticsDaily = sqliteTable(
  "analytics_daily",
  {
    day: text("day").notNull(),
    metric: text("metric").notNull(),
    /** story | article | category | source | surface | none */
    dimKind: text("dim_kind").notNull().default("none"),
    dimValue: text("dim_value").notNull().default(""),
    /** web | ios | android | instagram | facebook | whatsapp | direct | ... */
    channel: text("channel").notNull().default("direct"),
    count: integer("count").notNull().default(0),
    uniques: integer("uniques").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.metric, t.dimKind, t.dimValue, t.channel] })],
);
