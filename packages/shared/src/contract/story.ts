import { z } from "zod";
import { ArticleCardSchema, HeadlineSchema, TopicRefSchema } from "./article";
import {
  AiTextSchema,
  CategorySchema,
  DistrictIdSchema,
  ImageRefSchema,
  IsoDateTimeSchema,
  KeyPointSchema,
  OutboundSchema,
  PathSchema,
  RegionSchema,
  SensitiveClassSchema,
  SeoMetaSchema,
  ShortIdSchema,
  SlugSchema,
  SourceRefSchema,
} from "./common";

/** Why a card is in this feed ("neden gördüm", improvement #17): the label must be true. */
export const FeedReasonSchema = z.object({
  kind: z.enum([
    "follow-source",
    "follow-topic",
    "follow-district",
    "follow-category",
    "affinity",
    "popular",
    "breaking",
    "featured",
    "latest",
    "region",
  ]),
  label: z.string(),
  ref: z.string().nullable().default(null),
});
export type FeedReason = z.infer<typeof FeedReasonSchema>;

/** Card for a Story (cluster). The unit of every feed. Opens `/haber/{slug}-{shortId}`. */
export const StoryCardSchema = z.object({
  id: z.string(),
  shortId: ShortIdSchema,
  slug: SlugSchema,
  path: PathSchema,
  category: CategorySchema,
  region: RegionSchema,
  headline: HeadlineSchema,
  /** One-line teaser: AI summary first sentence when ok, else lead article excerpt (<= 180 chars). */
  teaser: z.string(),
  image: ImageRefSchema.nullable(),
  sourceCount: z.number().int().positive(),
  articleCount: z.number().int().positive(),
  /** Up to 3 sources shown as stacked chips. */
  sources: z.array(SourceRefSchema).min(1).max(3),
  /** First reporter, only when timestamps confirm (improvement #2). */
  firstReporter: SourceRefSchema.nullable().default(null),
  firstPublishedAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  districts: z.array(DistrictIdSchema).default([]),
  topics: z.array(TopicRefSchema).max(4).default([]),
  /** Lead article page (for sitemap-style deep link and share fallback). */
  leadArticlePath: PathSchema,
  heat: z.number().min(0).max(100).default(0),
  flags: z.object({
    breaking: z.boolean().default(false),
    featured: z.boolean().default(false),
    updated: z.boolean().default(false),
    sensitive: SensitiveClassSchema.nullable().default(null),
    /** An AI summary exists and passed the gates ("Özet" pill). */
    hasAiSummary: z.boolean().default(false),
    election: z.boolean().default(false),
  }),
  reason: FeedReasonSchema.nullable().default(null),
});
export type StoryCard = z.infer<typeof StoryCardSchema>;

export const TimelineEntrySchema = z.object({
  at: IsoDateTimeSchema,
  articleShortId: ShortIdSchema,
  sourceId: z.string(),
  sourceName: z.string(),
  headline: z.string(),
  path: PathSchema,
});

export const StorySourceEntrySchema = z.object({
  source: SourceRefSchema,
  article: ArticleCardSchema,
  isFirst: z.boolean(),
  outbound: OutboundSchema,
});

/** Story page: multi-source hub (synthesis, timeline, sources, headline comparison). */
export const StoryDetailSchema = StoryCardSchema.extend({
  summary: AiTextSchema,
  whyItMatters: AiTextSchema.nullable().default(null),
  keyPoints: z.array(KeyPointSchema).max(5).default([]),
  /** 150-350 word own-words synthesis paragraphs when enough material exists. */
  synthesis: z.array(z.string()).default([]),
  synthesisLabel: AiTextSchema.nullable().default(null),
  timeline: z.array(TimelineEntrySchema).default([]),
  sources: z.array(StorySourceEntrySchema).min(1),
  /** Each source's own headline side by side (improvement #2 / headline comparison view). */
  headlineComparison: z
    .array(z.object({ source: SourceRefSchema, headline: z.string(), path: PathSchema }))
    .default([]),
  related: z.array(StoryCardSchema).default([]),
  breadcrumbs: z.array(z.object({ name: z.string(), path: PathSchema })),
  seo: SeoMetaSchema,
  electionNotice: z.string().nullable().default(null),
  correction: z.object({ at: IsoDateTimeSchema, note: z.string() }).nullable().default(null),
});
export type StoryDetail = z.infer<typeof StoryDetailSchema>;
