import { z } from "zod";
import { CategorySchema, IsoDateTimeSchema, LocaleSchema, RegionSchema, SeoMetaSchema } from "./common";

/**
 * SEO contract (owned by the `seo` module). Additive only: `SeoMeta` in common.ts stays the minimal
 * shape every page already carries; `SeoBlock` extends it with everything `generateMetadata` and the
 * server-rendered JSON-LD need, so the web app never re-derives SEO facts.
 */

export const SEO_ROBOTS_INDEX = "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1";
export const SEO_ROBOTS_NOINDEX = "noindex,follow";
export const SEO_ROBOTS_GONE = "noindex,nofollow";

export const BreadcrumbItemSchema = z.object({ name: z.string(), url: z.string() });
export type BreadcrumbItem = z.infer<typeof BreadcrumbItemSchema>;

export const JsonLdNodeSchema = z.record(z.string(), z.unknown());
export type JsonLdNode = z.infer<typeof JsonLdNodeSchema>;

/** Full SEO block of a page. `jsonLd` is an array of nodes: render each as its own script tag. */
export const SeoBlockSchema = SeoMetaSchema.extend({
  ogTitle: z.string(),
  ogDescription: z.string(),
  ogType: z.enum(["article", "website"]),
  twitterCard: z.literal("summary_large_image"),
  ogLocale: z.string(),
  siteName: z.string(),
  breadcrumbs: z.array(BreadcrumbItemSchema),
  jsonLd: z.array(JsonLdNodeSchema),
  /** Why the page is (not) indexable; machine-readable codes from the indexation policy. */
  reasons: z.array(z.string()).default([]),
});
export type SeoBlock = z.infer<typeof SeoBlockSchema>;

// ---------- indexation ----------
export const IndexationDecisionSchema = z.object({
  indexable: z.boolean(),
  robots: z.string(),
  /** 200 = page exists, 410 = hidden / taken down (Gone). */
  status: z.union([z.literal(200), z.literal(410)]),
  reasons: z.array(z.string()),
});
export type IndexationDecision = z.infer<typeof IndexationDecisionSchema>;

export const IndexationPolicySchema = z.object({
  version: z.number().int(),
  robots: z.object({ index: z.string(), noindex: z.string(), gone: z.string() }),
  article: z.object({
    minOwnChars: z.number().int(),
    requireSnippetsAllowed: z.boolean(),
    requireAiAllowed: z.boolean(),
    brandedFallbackCountsAsImage: z.boolean(),
    sensitiveClasses: z.literal("any").or(z.array(z.string())),
    electionPolitical: z.enum(["noindex", "index"]),
  }),
  story: z.object({
    minGatedAiTexts: z.number().int(),
    minSourcesWithExcerpts: z.number().int(),
    sensitiveClasses: z.literal("any").or(z.array(z.string())),
    electionPolitical: z.enum(["noindex", "index"]),
  }),
  goneStates: z.array(z.string()),
  neverIndex: z.array(z.string()),
  hubs: z.object({ crawlablePaginationMaxPage: z.number().int(), minItems: z.number().int() }),
});
export type IndexationPolicy = z.infer<typeof IndexationPolicySchema>;

// ---------- sitemaps ----------
export const SITEMAP_KINDS = ["articles", "stories", "news", "images"] as const;
export const SitemapKindSchema = z.enum(SITEMAP_KINDS);
export type SitemapKind = z.infer<typeof SitemapKindSchema>;
export const SITEMAP_MAX_URLS = 50_000;

export const SitemapImageSchema = z.object({
  loc: z.string(),
  title: z.string().optional(),
  caption: z.string().optional(),
});
export const SitemapEntrySchema = z.object({
  loc: z.string(),
  /** Real modification time (ISO-8601 with Z). */
  lastmod: IsoDateTimeSchema,
  changefreq: z.enum(["always", "hourly", "daily", "weekly", "monthly", "yearly", "never"]).optional(),
  priority: z.number().min(0).max(1).optional(),
  news: z
    .object({
      title: z.string(),
      publishedAt: IsoDateTimeSchema,
      language: z.string(),
      publicationName: z.string(),
    })
    .optional(),
  images: z.array(SitemapImageSchema).optional(),
});
export type SitemapEntry = z.infer<typeof SitemapEntrySchema>;

export const SitemapIndexItemSchema = z.object({
  /** Web-facing path, e.g. /sitemaps/articles-20261126.xml */
  path: z.string(),
  loc: z.string(),
  lastmod: IsoDateTimeSchema,
  kind: SitemapKindSchema,
  count: z.number().int(),
});
export type SitemapIndexItem = z.infer<typeof SitemapIndexItemSchema>;
export const SitemapIndexResponseSchema = z.object({
  generatedAt: IsoDateTimeSchema,
  items: z.array(SitemapIndexItemSchema),
});
export const SitemapDayResponseSchema = z.object({
  kind: SitemapKindSchema,
  day: z.string(),
  count: z.number().int(),
  entries: z.array(SitemapEntrySchema),
});

// ---------- robots / feeds / indexnow ----------
export const RobotsDataSchema = z.object({
  text: z.string(),
  sitemaps: z.array(z.string()),
  rules: z.array(
    z.object({ userAgent: z.string(), allow: z.array(z.string()), disallow: z.array(z.string()) }),
  ),
});
export type RobotsData = z.infer<typeof RobotsDataSchema>;

export const FeedScopeSchema = z.object({
  category: CategorySchema.optional(),
  region: RegionSchema.optional(),
  locale: LocaleSchema.default("tr"),
});
export const FEED_FORMATS = ["rss", "atom", "json"] as const;
export type FeedFormat = (typeof FEED_FORMATS)[number];

export const IndexNowStatusSchema = z.object({
  enabled: z.boolean(),
  lastRunAt: IsoDateTimeSchema.nullable(),
  lastSubmitted: z.number().int(),
  pending: z.number().int(),
});

/** Result of `GET /v1/seo/check/:kind/:shortId` (used by scripts/seo-lint.mjs for noindex parity). */
export const SeoCheckResponseSchema = IndexationDecisionSchema.extend({
  kind: z.enum(["article", "story"]),
  shortId: z.string(),
  canonical: z.string().nullable(),
});
