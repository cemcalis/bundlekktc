import { z } from "zod";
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

export const TopicRefSchema = z.object({
  slug: SlugSchema,
  kind: z.enum(["place", "theme", "org", "person"]),
  name: z.string(),
  path: PathSchema,
});
export type TopicRef = z.infer<typeof TopicRefSchema>;

/** Back-link from an Article page to its Story hub ("Bu haber şu gelişmenin parçası"). */
export const StoryRefSchema = z.object({
  shortId: ShortIdSchema,
  slug: SlugSchema,
  path: PathSchema,
  headline: z.string(),
  sourceCount: z.number().int().positive(),
});
export type StoryRef = z.infer<typeof StoryRefSchema>;

/** Headline with the neutral/original pair; `original` is always present (permanent toggle). */
export const HeadlineSchema = z.object({
  /** What to show by default: neutral AI headline when allowed and gate-checked, else original. */
  text: z.string(),
  original: z.string(),
  isAi: z.boolean(),
});
export type Headline = z.infer<typeof HeadlineSchema>;

/** Card for one ingested article (listings: archive, source hub, search). Opens `/{category}/{slug}-{shortId}`. */
export const ArticleCardSchema = z.object({
  id: z.string(),
  shortId: ShortIdSchema,
  slug: SlugSchema,
  path: PathSchema,
  category: CategorySchema,
  region: RegionSchema,
  source: SourceRefSchema,
  headline: HeadlineSchema,
  /** Plain text, at most 300 chars (display default 180); empty for link-only sources. */
  excerpt: z.string(),
  image: ImageRefSchema.nullable(),
  publishedAt: IsoDateTimeSchema,
  sensitive: SensitiveClassSchema.nullable().default(null),
  story: StoryRefSchema.nullable().default(null),
});
export type ArticleCard = z.infer<typeof ArticleCardSchema>;

export const BreadcrumbSchema = z.array(z.object({ name: z.string(), path: PathSchema }));

/** Everything the Article page renders (server-side) for SEO. */
export const ArticleDetailSchema = ArticleCardSchema.extend({
  updatedAt: IsoDateTimeSchema,
  author: z.string().nullable().default(null),
  /** `/yazar/{authorKey}` exists when the byline is a person (authors API) */
  authorKey: z.string().nullable().default(null),
  /** article language (tr, en, ...): drives the "AI ile çevrildi" toggle */
  lang: z.string().default("tr"),
  districts: z.array(DistrictIdSchema).default([]),
  topics: z.array(TopicRefSchema).default([]),
  /** "Haberin Özeti": AI summary lead (<= 60 words) or extractive fallback. */
  summary: AiTextSchema,
  whyItMatters: AiTextSchema.nullable().default(null),
  keyPoints: z.array(KeyPointSchema).max(5).default([]),
  /** Own-words body paragraphs (synthesis); empty when thin. Never publisher text. */
  body: z.array(z.string()).default([]),
  outbound: OutboundSchema,
  related: z.array(ArticleCardSchema).default([]),
  breadcrumbs: BreadcrumbSchema,
  seo: SeoMetaSchema,
  /** Open corrections affecting this item (public log, CONTENT-POLICY §8). */
  correction: z.object({ at: IsoDateTimeSchema, note: z.string() }).nullable().default(null),
});
export type ArticleDetail = z.infer<typeof ArticleDetailSchema>;
