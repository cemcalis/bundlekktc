import { z } from "zod";
import { IsoDateTimeSchema, ShortIdSchema, SlugSchema } from "./common";
import { ArticleListingSchema } from "./feed";

/** Authors are derived from feed bylines: `key` = ASCII slug of the byline (stable, no PII beyond the public byline). */
export const AuthorSchema = z.object({
  key: SlugSchema,
  name: z.string(),
  sourceId: z.string().nullable().default(null),
  sourceName: z.string().nullable().default(null),
  articleCount: z.number().int().nonnegative(),
  lastPublishedAt: IsoDateTimeSchema.nullable().default(null),
  path: z.string(),
});
export type Author = z.infer<typeof AuthorSchema>;

export const AuthorListSchema = z.object({ items: z.array(AuthorSchema) });
export const AuthorDetailSchema = z.object({
  author: AuthorSchema,
  listing: ArticleListingSchema,
});
export type AuthorDetail = z.infer<typeof AuthorDetailSchema>;

/** Anonymous like counter: only a salted hash of the voter is stored (never IP/device id in clear). */
export const LIKE_SUBJECTS = ["story", "article"] as const;
export const LikeStateSchema = z.object({ count: z.number().int().nonnegative(), liked: z.boolean() });
export type LikeState = z.infer<typeof LikeStateSchema>;
export const LikeParamsSchema = z.object({ subject: z.enum(LIKE_SUBJECTS), shortId: ShortIdSchema });

/** AI translation of a foreign-language article's headline + excerpt (never the body). */
export const TranslationSchema = z.object({
  state: z.enum(["ok", "unavailable", "refused"]),
  reason: z.string().nullable(),
  target: z.enum(["tr", "en"]),
  headline: z.string().nullable(),
  excerpt: z.string().nullable(),
  /** "AI ile çevrildi" in the target language */
  label: z.string(),
  /** "Orijinalini gör" in the target language */
  originalLabel: z.string(),
  generatedAt: IsoDateTimeSchema.nullable(),
});
export type Translation = z.infer<typeof TranslationSchema>;
