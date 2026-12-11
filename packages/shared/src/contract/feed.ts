import { z } from "zod";
import { ArticleCardSchema, TopicRefSchema } from "./article";
import {
  CategorySchema,
  DistrictIdSchema,
  IsoDateSchema,
  IsoDateTimeSchema,
  PageQuerySchema,
  PathSchema,
  pageOf,
  RegionSchema,
  SeoMetaSchema,
  SlugSchema,
  SourceIdSchema,
} from "./common";
import { PublicSourceSchema } from "./source";
import { StoryCardSchema } from "./story";

export const FeedScopeQuerySchema = PageQuerySchema.extend({
  region: RegionSchema.optional(),
  district: DistrictIdSchema.optional(),
  category: CategorySchema.optional(),
  sort: z.enum(["latest", "popular"]).default("latest"),
});
export type FeedScopeQuery = z.infer<typeof FeedScopeQuerySchema>;

export const HomeQuerySchema = z.object({
  region: RegionSchema.optional(),
  district: DistrictIdSchema.optional(),
});
export type HomeQuery = z.infer<typeof HomeQuerySchema>;

/** Home ("Akış") sections. Order is decided by the server; clients render in array order. */
export const HomeSectionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("breaking"),
    id: z.string(),
    title: z.string(),
    stories: z.array(StoryCardSchema),
  }),
  z.object({
    type: z.literal("highlights"),
    id: z.string(),
    title: z.string(),
    stories: z.array(StoryCardSchema).max(6),
  }),
  z.object({
    type: z.literal("digest"),
    id: z.string(),
    title: z.string(),
    edition: z.enum(["morning", "evening"]),
    date: IsoDateSchema,
    itemCount: z.number().int(),
    path: PathSchema,
  }),
  z.object({
    type: z.literal("popular"),
    id: z.string(),
    title: z.string(),
    stories: z.array(StoryCardSchema),
  }),
  z.object({
    type: z.literal("latest"),
    id: z.string(),
    title: z.string(),
    stories: z.array(StoryCardSchema),
    nextCursor: z.string().nullable(),
  }),
  z.object({
    type: z.literal("category"),
    id: z.string(),
    title: z.string(),
    category: CategorySchema,
    stories: z.array(StoryCardSchema),
  }),
  z.object({
    type: z.literal("district"),
    id: z.string(),
    title: z.string(),
    district: DistrictIdSchema,
    stories: z.array(StoryCardSchema),
  }),
  z.object({
    type: z.literal("services"),
    id: z.string(),
    title: z.string(),
    tiles: z.array(z.enum(["weather", "fx", "gold", "prayer", "pharmacy", "holidays", "emergency"])),
  }),
]);
export type HomeSection = z.infer<typeof HomeSectionSchema>;

export const HomeFeedSchema = z.object({
  generatedAt: IsoDateTimeSchema,
  region: RegionSchema,
  district: DistrictIdSchema.nullable(),
  /** Visible banner text during election mode (CONTENT-POLICY §9), else null. */
  electionBanner: z.string().nullable().default(null),
  sections: z.array(HomeSectionSchema),
});
export type HomeFeed = z.infer<typeof HomeFeedSchema>;

export const StoryPageSchema = pageOf(StoryCardSchema);
export type StoryPage = z.infer<typeof StoryPageSchema>;
export const ArticlePageSchema = pageOf(ArticleCardSchema);
export type ArticlePage = z.infer<typeof ArticlePageSchema>;

/** Hub header shared by category / topic / district / source / archive listings. */
export const ListingMetaSchema = z.object({
  kind: z.enum([
    "category",
    "topic",
    "district",
    "source",
    "archive",
    "latest",
    "popular",
    "breaking",
    "featured",
  ]),
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  path: PathSchema,
  total: z.number().int().nonnegative().nullable().default(null),
  seo: SeoMetaSchema,
});
export type ListingMeta = z.infer<typeof ListingMetaSchema>;

export const StoryListingSchema = StoryPageSchema.extend({ meta: ListingMetaSchema });
export type StoryListing = z.infer<typeof StoryListingSchema>;
export const ArticleListingSchema = ArticlePageSchema.extend({ meta: ListingMetaSchema });
export type ArticleListing = z.infer<typeof ArticleListingSchema>;

export const TopicSchema = TopicRefSchema.extend({
  nameEn: z.string(),
  storyCount7d: z.number().int().nonnegative().nullable().default(null),
  districtId: DistrictIdSchema.nullable().default(null),
});
export type Topic = z.infer<typeof TopicSchema>;
export const TopicListSchema = z.object({ items: z.array(TopicSchema) });
export const SourceListSchema = z.object({ items: z.array(PublicSourceSchema) });
export type SourceList = z.infer<typeof SourceListSchema>;

/** Query for archive pages: `/v1/archive/{date}`; crawlable `?page=n` is a web concern, API uses cursors. */
export const ArchiveParamsSchema = z.object({ date: IsoDateSchema });

export const SlugParamSchema = z.object({ slug: SlugSchema });
export const SourceParamSchema = z.object({ id: SourceIdSchema });
