import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { createdAt, json, pk, updatedAt } from "./_helpers";

/**
 * Social engine queue. A post is published only when state='approved'|'scheduled' passes
 * canAutopost() and ADA_DRY_RUN_SOCIAL is off; otherwise it ends as 'dry_run' (rendered, not sent).
 */
export const socialPosts = sqliteTable(
  "social_posts",
  {
    id: pk(),
    /** instagram | facebook | whatsapp | web_push | x */
    channel: text("channel").notNull(),
    /** story | story_ig (story format) | portrait | square | carousel | link | digest | services | recap */
    format: text("format").notNull(),
    /** story | article | digest | services | recap */
    subjectKind: text("subject_kind").notNull(),
    subjectId: text("subject_id"),
    caption: text("caption").notNull().default(""),
    hashtags: json<string[]>("hashtags"),
    shortLinkId: text("short_link_id"),
    /** draft | pending_approval | approved | scheduled | published | dry_run | failed | blocked | cancelled */
    state: text("state").notNull().default("draft"),
    blockedReason: text("blocked_reason"),
    scheduledFor: text("scheduled_for"),
    publishedAt: text("published_at"),
    externalId: text("external_id"),
    error: text("error"),
    approvedBy: text("approved_by"),
    approvedAt: text("approved_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("social_posts_state_idx").on(t.state, t.scheduledFor),
    index("social_posts_subject_idx").on(t.subjectKind, t.subjectId),
  ],
);

export const socialAssets = sqliteTable(
  "social_assets",
  {
    id: pk(),
    postId: text("post_id"),
    subjectKind: text("subject_kind").notNull(),
    subjectId: text("subject_id").notNull(),
    /** og | story | portrait | square | carousel | digest */
    kind: text("kind").notNull(),
    variant: text("variant").notNull().default("light"),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes"),
    /** Content hash of render inputs: same inputs => same asset (cache). */
    inputHash: text("input_hash").notNull(),
    /** Relative path under the asset cache dir; null when rendered on demand only. */
    path: text("path"),
    usesPublisherImage: integer("uses_publisher_image", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("social_assets_hash_idx").on(t.kind, t.variant, t.inputHash),
    index("social_assets_subject_idx").on(t.subjectKind, t.subjectId),
  ],
);

export const shortLinks = sqliteTable(
  "short_links",
  {
    id: pk(),
    code: text("code").notNull(),
    targetPath: text("target_path").notNull(),
    subjectKind: text("subject_kind"),
    subjectId: text("subject_id"),
    channel: text("channel").notNull().default("direct"),
    utm: json<Record<string, string>>("utm"),
    createdAt: createdAt(),
    expiresAt: text("expires_at"),
  },
  (t) => [
    uniqueIndex("short_links_code_idx").on(t.code),
    index("short_links_subject_idx").on(t.subjectKind, t.subjectId),
  ],
);

/** Click log without IP or user identifiers; aggregated daily, raw rows kept 90 days. */
export const linkClicks = sqliteTable(
  "link_clicks",
  {
    id: pk(),
    shortLinkId: text("short_link_id")
      .notNull()
      .references(() => shortLinks.id, { onDelete: "cascade" }),
    clickedAt: text("clicked_at").notNull(),
    day: text("day").notNull(),
    channel: text("channel").notNull(),
    /** Coarse class only: ios | android | desktop | bot | unknown. */
    uaClass: text("ua_class").notNull().default("unknown"),
    referrerHost: text("referrer_host"),
  },
  (t) => [index("link_clicks_link_idx").on(t.shortLinkId, t.day), index("link_clicks_day_idx").on(t.day)],
);
