import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { bool, json } from "./_helpers";

/** Last good payload of each Rehber service (weather/fx/gold/prayer/pharmacies/holidays/emergency/outages). */
export const serviceSnapshots = sqliteTable(
  "service_snapshots",
  {
    kind: text("kind").notNull(),
    /** district id, date or "all". */
    key: text("key").notNull().default("all"),
    data: json<unknown>("data").notNull(),
    source: text("source").notNull(),
    fetchedAt: text("fetched_at").notNull(),
    validUntil: text("valid_until").notNull(),
    /** Consecutive failed refreshes; payload is served with stale=true while > 0. */
    failures: integer("failures").notNull().default(0),
    lastError: text("last_error"),
    stale: bool("stale").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.kind, t.key] }), index("service_snapshots_valid_idx").on(t.validUntil)],
);
