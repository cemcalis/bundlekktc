import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { bool, createdAt, json, pk, updatedAt } from "./_helpers";
import { articles } from "./articles";

/** A Story ("demet") clusters articles about one event; it is the unit of every feed. */
export const stories = sqliteTable(
  "stories",
  {
    id: pk(),
    shortId: text("short_id").notNull(),
    slug: text("slug").notNull(),
    category: text("category").notNull(),
    region: text("region").notNull(),
    leadArticleId: text("lead_article_id"),
    firstArticleId: text("first_article_id"),
    /** Headline of the lead article, verbatim (always reachable). */
    originalTitle: text("original_title").notNull(),
    /** Neutral AI headline once it passed the gates; null => show original. */
    neutralTitle: text("neutral_title"),
    titleFold: text("title_fold").notNull(),
    /** Folded neutral headline + summary + source names for search; maintained by the cluster/ai modules. */
    bodyFold: text("body_fold").notNull().default(""),
    articleCount: integer("article_count").notNull().default(1),
    sourceCount: integer("source_count").notNull().default(1),
    firstPublishedAt: text("first_published_at").notNull(),
    lastPublishedAt: text("last_published_at").notNull(),
    /** Ranking signals (rank module): heat 0-100, decayed over time. */
    heat: real("heat").notNull().default(0),
    heatUpdatedAt: text("heat_updated_at"),
    popularity: real("popularity").notNull().default(0),
    viewCount: integer("view_count").notNull().default(0),
    isBreaking: bool("is_breaking").notNull().default(false),
    breakingAt: text("breaking_at"),
    isFeatured: bool("is_featured").notNull().default(false),
    featuredRank: integer("featured_rank"),
    /** Editor pin (admin): sorts above heat inside highlights. */
    pinnedUntil: text("pinned_until"),
    sensitiveClass: text("sensitive_class"),
    electionPolitical: bool("election_political").notNull().default(false),
    /** Set when evidence is thin / reports reverted AI text (CONTENT-POLICY §5.5, §5.12). */
    aiBlocked: bool("ai_blocked").notNull().default(false),
    /** Clustering features: top keywords + simhash of the lead; JSON for flexibility. */
    features: json<{ keywords?: string[]; simhash?: string; entities?: string[] }>("features"),
    districts: json<string[]>("districts"),
    /** visible | hidden | merged | taken_down */
    state: text("state").notNull().default("visible"),
    mergedInto: text("merged_into"),
    indexable: bool("indexable").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("stories_short_id_idx").on(t.shortId),
    index("stories_feed_idx").on(t.state, t.region, t.category, t.lastPublishedAt),
    index("stories_latest_idx").on(t.state, t.lastPublishedAt),
    index("stories_heat_idx").on(t.state, t.region, t.heat),
    index("stories_breaking_idx").on(t.isBreaking, t.breakingAt),
    index("stories_featured_idx").on(t.isFeatured, t.featuredRank),
    index("stories_day_idx").on(t.state, t.firstPublishedAt),
  ],
);

export const storyArticles = sqliteTable(
  "story_articles",
  {
    storyId: text("story_id")
      .notNull()
      .references(() => stories.id, { onDelete: "cascade" }),
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    /** first | lead | member */
    role: text("role").notNull().default("member"),
    similarity: real("similarity"),
    addedAt: text("added_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.storyId, t.articleId] }),
    index("story_articles_article_idx").on(t.articleId),
  ],
);

export const topics = sqliteTable(
  "topics",
  {
    id: pk(),
    slug: text("slug").notNull(),
    /** place | theme | org | person */
    kind: text("kind").notNull(),
    nameTr: text("name_tr").notNull(),
    nameEn: text("name_en").notNull(),
    districtId: text("district_id"),
    /** foldTr'd matching hints (JSON array). */
    aliases: json<string[]>("aliases"),
    seeded: bool("seeded").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("topics_slug_idx").on(t.slug), index("topics_kind_idx").on(t.kind)],
);

export const storyTopics = sqliteTable(
  "story_topics",
  {
    storyId: text("story_id")
      .notNull()
      .references(() => stories.id, { onDelete: "cascade" }),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    score: real("score").notNull().default(1),
    /** rule | ai | manual */
    origin: text("origin").notNull().default("rule"),
  },
  (t) => [
    primaryKey({ columns: [t.storyId, t.topicId] }),
    index("story_topics_topic_idx").on(t.topicId, t.storyId),
  ],
);

export const articleTopics = sqliteTable(
  "article_topics",
  {
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    score: real("score").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.articleId, t.topicId] }), index("article_topics_topic_idx").on(t.topicId)],
);

/** Named entities (people/orgs/places) extracted by the NER step; optionally promoted to a topic. */
export const entities = sqliteTable(
  "entities",
  {
    id: pk(),
    kind: text("kind").notNull(),
    name: text("name").notNull(),
    nameFold: text("name_fold").notNull(),
    topicId: text("topic_id"),
    mentionCount: integer("mention_count").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("entities_kind_name_idx").on(t.kind, t.nameFold)],
);

export const articleEntities = sqliteTable(
  "article_entities",
  {
    articleId: text("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "cascade" }),
    entityId: text("entity_id")
      .notNull()
      .references(() => entities.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.articleId, t.entityId] }),
    index("article_entities_entity_idx").on(t.entityId),
  ],
);
