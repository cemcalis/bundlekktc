import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { bool, createdAt, pk, updatedAt } from "./_helpers";
import { sources } from "./sources";

/**
 * One row per ingested item. `title` is the publisher headline verbatim; `excerpt` is sanitized plain
 * text (<= 300 chars, CONTENT-POLICY §3). `titleFold`/`excerptFold` are foldTr() copies kept by app
 * code; the FTS triggers (db/fts.ts) read them, because SQLite cannot fold Turkish itself.
 */
export const articles = sqliteTable(
  "articles",
  {
    id: pk(),
    shortId: text("short_id").notNull(),
    sourceId: text("source_id")
      .notNull()
      .references(() => sources.id),
    feedId: text("feed_id"),
    guid: text("guid"),
    url: text("url").notNull(),
    /** sha1 of the normalized URL (utm/fragment stripped); dedupe key per source. */
    urlHash: text("url_hash").notNull(),
    slug: text("slug").notNull(),
    category: text("category").notNull(),
    region: text("region").notNull(),
    lang: text("lang").notNull().default("tr"),
    title: text("title").notNull(),
    titleFold: text("title_fold").notNull(),
    excerpt: text("excerpt").notNull().default(""),
    excerptFold: text("excerpt_fold").notNull().default(""),
    author: text("author"),
    /** ASCII slug of the byline (authors.key); filled by ingest and backfilled by applyExtras. */
    authorKey: text("author_key"),
    publishedAt: text("published_at").notNull(),
    fetchedAt: text("fetched_at").notNull(),
    /** Publisher-side modification, when the feed says so. */
    modifiedAt: text("modified_at"),
    /** Near-duplicate fingerprint of title+excerpt (simhash hex) used by clustering. */
    simhash: text("simhash"),
    contentHash: text("content_hash"),
    storyId: text("story_id"),
    /** visible | hidden | taken_down | duplicate */
    state: text("state").notNull().default("visible"),
    hiddenReason: text("hidden_reason"),
    sensitiveClass: text("sensitive_class"),
    /** SEO indexation decision made by the seo module; false => noindex,follow. */
    indexable: bool("indexable").notNull().default(false),
    /** Items that matched a political/election rule (CONTENT-POLICY §9). */
    electionPolitical: bool("election_political").notNull().default(false),
    viewCount: integer("view_count").notNull().default(0),
    expiresAt: text("expires_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("articles_short_id_idx").on(t.shortId),
    uniqueIndex("articles_source_url_idx").on(t.sourceId, t.urlHash),
    index("articles_published_idx").on(t.state, t.publishedAt),
    index("articles_feed_idx").on(t.state, t.region, t.category, t.publishedAt),
    index("articles_story_idx").on(t.storyId),
    index("articles_source_pub_idx").on(t.sourceId, t.publishedAt),
    index("articles_day_idx").on(t.state, t.publishedAt, t.indexable),
    index("articles_expires_idx").on(t.expiresAt),
    index("articles_author_idx").on(t.authorKey, t.publishedAt),
  ],
);

/** Images known for an article. Only feed-supplied images are `allowed` unless the source allows og:image. */
export const articleImages = sqliteTable(
  "article_images",
  {
    id: pk(),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    /** feed | og | wp-embed | content-html */
    kind: text("kind").notNull(),
    originalUrl: text("original_url").notNull(),
    width: integer("width"),
    height: integer("height"),
    thumbhash: text("thumbhash"),
    dominantColor: text("dominant_color"),
    credit: text("credit"),
    alt: text("alt"),
    /** Passed canUseImage(): proxyable. false rows are kept for audit, never served. */
    allowed: bool("allowed").notNull().default(false),
    isPrimary: bool("is_primary").notNull().default(false),
    fetchedAt: text("fetched_at"),
    purgedAt: text("purged_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("article_images_article_idx").on(t.articleId),
    uniqueIndex("article_images_url_idx").on(t.articleId, t.originalUrl),
  ],
);
