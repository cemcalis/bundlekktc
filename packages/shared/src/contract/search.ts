import { z } from "zod";
import { ArticleCardSchema } from "./article";
import { CategorySchema, DistrictIdSchema, PageQuerySchema, PathSchema, RegionSchema } from "./common";
import { AuthorSchema } from "./engage";
import { TopicSchema } from "./feed";
import { PublicSourceSchema } from "./source";
import { StoryCardSchema } from "./story";

export const SearchQuerySchema = PageQuerySchema.extend({
  q: z.string().trim().min(1).max(200),
  type: z.enum(["all", "stories", "articles", "sources", "topics", "authors"]).default("all"),
  region: RegionSchema.optional(),
  category: CategorySchema.optional(),
  district: DistrictIdSchema.optional(),
});
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

/** Results are grouped; `stories` and `articles` paginate with `nextCursor` (cursor applies to `type`). */
export const SearchResponseSchema = z.object({
  q: z.string(),
  stories: z.array(StoryCardSchema),
  articles: z.array(ArticleCardSchema),
  sources: z.array(PublicSourceSchema),
  topics: z.array(TopicSchema),
  authors: z.array(AuthorSchema).default([]),
  nextCursor: z.string().nullable(),
  total: z.number().int().nonnegative().nullable().default(null),
});
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

export const SuggestQuerySchema = z.object({
  q: z.string().trim().min(1).max(80),
  limit: z.coerce.number().int().min(1).max(10).default(8),
});
export const SuggestionSchema = z.object({
  kind: z.enum(["query", "source", "topic", "district", "story", "author"]),
  text: z.string(),
  path: PathSchema.nullable().default(null),
});
export const SuggestResponseSchema = z.object({ q: z.string(), suggestions: z.array(SuggestionSchema) });
export type SuggestResponse = z.infer<typeof SuggestResponseSchema>;
