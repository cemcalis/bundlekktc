import type { FeedConfig, SourceConfig } from "@ada/shared";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { bool, createdAt, json, pk, updatedAt } from "./_helpers";

/**
 * Runtime copy of the source registry. JSON files (data/sources/*.json, user.json) are the seed;
 * after the first sync this table is the source of truth (admin edits win; takedown flags persist).
 * `config` holds the full unified SourceConfig; hot columns are denormalized for queries/gates.
 */
export const sources = sqliteTable(
  "sources",
  {
    id: pk(),
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    region: text("region").notNull(),
    country: text("country").notNull().default("KKTC"),
    lang: text("lang").notNull().default("tr"),
    kind: text("kind").notNull(),
    homepage: text("homepage").notNull(),
    logoUrl: text("logo_url"),
    enabled: bool("enabled").notNull().default(false),
    weight: real("weight").notNull().default(0.5),
    defaultCategory: text("default_category").notNull().default("gundem"),
    // policy hot columns (see effectiveSourcePolicy)
    reuse: text("reuse").notNull().default("snippet+link"),
    aiProcessing: text("ai_processing").notNull().default("none"),
    contentMode: text("content_mode").notNull().default("summary"),
    imageProxy: bool("image_proxy").notNull().default(true),
    imageOgImage: bool("image_og_image").notNull().default(false),
    imageSocial: bool("image_social").notNull().default(false),
    socialImages: bool("social_images").notNull().default(false),
    robotsCheckedAt: text("robots_checked_at"),
    tosReviewedAt: text("tos_reviewed_at"),
    /** active | paused | taken_down | blocked (bot challenge) | error */
    status: text("status").notNull().default("active"),
    pausedReason: text("paused_reason"),
    origin: text("origin").notNull().default("catalog"),
    config: json<SourceConfig>("config").notNull(),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    lastSuccessAt: text("last_success_at"),
    lastItemAt: text("last_item_at"),
    lastError: text("last_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sources_enabled_idx").on(t.enabled, t.status), index("sources_region_idx").on(t.region)],
);

export const sourceFeeds = sqliteTable(
  "source_feeds",
  {
    id: pk(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    type: text("type").notNull(),
    category: text("category"),
    label: text("label").notNull().default(""),
    intervalMin: integer("interval_min").notNull().default(30),
    enabled: bool("enabled").notNull().default(true),
    config: json<FeedConfig>("config").notNull(),
    etag: text("etag"),
    lastModified: text("last_modified"),
    contentHash: text("content_hash"),
    nextFetchAt: text("next_fetch_at"),
    lastFetchedAt: text("last_fetched_at"),
    lastSuccessAt: text("last_success_at"),
    failCount: integer("fail_count").notNull().default(0),
    lastItemCount: integer("last_item_count"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("source_feeds_url_idx").on(t.sourceId, t.url),
    index("source_feeds_due_idx").on(t.enabled, t.nextFetchAt),
  ],
);

export const ingestRuns = sqliteTable(
  "ingest_runs",
  {
    id: pk(),
    sourceId: text("source_id").notNull(),
    feedId: text("feed_id"),
    startedAt: text("started_at").notNull(),
    finishedAt: text("finished_at"),
    /** ok | not_modified | error | blocked | skipped */
    status: text("status").notNull(),
    httpStatus: integer("http_status"),
    itemsSeen: integer("items_seen").notNull().default(0),
    itemsNew: integer("items_new").notNull().default(0),
    itemsUpdated: integer("items_updated").notNull().default(0),
    itemsDropped: integer("items_dropped").notNull().default(0),
    durationMs: integer("duration_ms"),
    error: text("error"),
  },
  (t) => [index("ingest_runs_source_idx").on(t.sourceId, t.startedAt)],
);
