import { z } from "zod";
import { CategorySchema, RegionSchema } from "./common";
import { FollowSchema, MuteSchema } from "./profile";
import { PublicSourceSchema } from "./source";

/**
 * Content store ("Icerik Magazasi"), curated packages, interest chips and "Benim Ada'm".
 * Everything is built on the existing profile follows/mutes: a package is only a named bundle of follows.
 */

export const CATALOG_PACKAGE_ICONS = [
  "newspaper",
  "trending-up",
  "trophy",
  "cpu",
  "heart-pulse",
  "graduation-cap",
  "palm-tree",
  "sparkles",
  "globe",
  "vote",
  "landmark",
  "map-pin",
  "languages",
  "building",
] as const;

export const CatalogTopicRefSchema = z.object({ slug: z.string(), name: z.string(), path: z.string() });
export type CatalogTopicRef = z.infer<typeof CatalogTopicRefSchema>;

/** Publisher tile (store grid). Follow counts are real device counts, never inflated. */
export const CatalogSourceSchema = PublicSourceSchema.pick({
  id: true,
  name: true,
  shortName: true,
  region: true,
  lang: true,
  kind: true,
  homepage: true,
  logoUrl: true,
  defaultCategory: true,
  linkOnly: true,
  lastItemAt: true,
  articleCount7d: true,
}).extend({
  path: z.string(),
  followerCount: z.number().int().nonnegative(),
  /** Editor-picked ("Onerilen") */
  suggested: z.boolean(),
  /** ids of the curated packages that include this source */
  packageIds: z.array(z.string()),
});
export type CatalogSource = z.infer<typeof CatalogSourceSchema>;

export const CatalogSourceQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  region: RegionSchema.optional(),
  category: CategorySchema.optional(),
  lang: z.string().trim().min(2).max(8).optional(),
  sort: z.enum(["suggested", "popular", "recent", "name"]).default("suggested"),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type CatalogSourceQuery = z.infer<typeof CatalogSourceQuerySchema>;

export const CatalogSourceListSchema = z.object({
  items: z.array(CatalogSourceSchema),
  total: z.number().int().nonnegative(),
  categories: z.array(z.object({ slug: CategorySchema, count: z.number().int().nonnegative() })),
});
export type CatalogSourceList = z.infer<typeof CatalogSourceListSchema>;

const PackageSourceSchema = z.object({
  id: z.string(),
  name: z.string(),
  shortName: z.string(),
  logoUrl: z.string().nullable(),
  path: z.string(),
});

export const CatalogPackageSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  icon: z.enum(CATALOG_PACKAGE_ICONS),
  category: CategorySchema,
  featured: z.boolean(),
  path: z.string(),
  /** a few publishers for the card stack */
  sourcePreview: z.array(PackageSourceSchema).max(5),
  counts: z.object({
    sources: z.number().int().nonnegative(),
    topics: z.number().int().nonnegative(),
    districts: z.number().int().nonnegative(),
    categories: z.number().int().nonnegative(),
  }),
  followerCount: z.number().int().nonnegative(),
  /** The follows this package creates (kind + ref): lets clients show "followed / partly / not" without extra calls. */
  follows: z.array(z.object({ kind: FollowSchema.shape.kind, ref: z.string() })),
});
export type CatalogPackage = z.infer<typeof CatalogPackageSchema>;

export const CatalogPackageDetailSchema = CatalogPackageSchema.extend({
  sources: z.array(PackageSourceSchema),
  topics: z.array(CatalogTopicRefSchema),
  districts: z.array(z.object({ id: z.string(), name: z.string() })),
  categories: z.array(z.object({ slug: CategorySchema, name: z.string() })),
});
export type CatalogPackageDetail = z.infer<typeof CatalogPackageDetailSchema>;

export const CatalogPackageListSchema = z.object({ items: z.array(CatalogPackageSchema) });
export type CatalogPackageList = z.infer<typeof CatalogPackageListSchema>;

export const FollowPackageResultSchema = z.object({
  packageId: z.string(),
  added: z.array(z.object({ kind: FollowSchema.shape.kind, ref: z.string() })),
  alreadyFollowing: z.number().int().nonnegative(),
  /** Items skipped because the profile muted them (a mute always wins) or the follow limit was hit. */
  skipped: z.array(
    z.object({
      kind: FollowSchema.shape.kind,
      ref: z.string(),
      reason: z.enum(["muted", "limit"]),
    }),
  ),
  totalFollows: z.number().int().nonnegative(),
});
export type FollowPackageResult = z.infer<typeof FollowPackageResultSchema>;

export const CatalogSearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(80),
  limit: z.coerce.number().int().min(1).max(30).default(12),
});
export const CatalogSearchResultSchema = z.object({
  q: z.string(),
  sources: z.array(CatalogSourceSchema),
  topics: z.array(CatalogTopicRefSchema.extend({ kind: z.enum(["place", "theme", "org", "person"]) })),
  packages: z.array(CatalogPackageSchema),
});
export type CatalogSearchResult = z.infer<typeof CatalogSearchResultSchema>;

/** Interest chip for onboarding; `follows` is what a tap creates. */
export const InterestChipSchema = z.object({
  id: z.string(),
  name: z.string(),
  icon: z.enum(CATALOG_PACKAGE_ICONS),
  follows: z.array(z.object({ kind: FollowSchema.shape.kind, ref: z.string() })),
});
export type InterestChip = z.infer<typeof InterestChipSchema>;

export const CatalogSuggestQuerySchema = z.object({
  region: RegionSchema.default("kktc"),
  district: z.string().trim().max(32).optional(),
  /** comma separated interest chip ids */
  interests: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) =>
      v
        ? v
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean)
            .slice(0, 20)
        : [],
    ),
});
export const CatalogSuggestionsSchema = z.object({
  interests: z.array(InterestChipSchema),
  districts: z.array(z.object({ id: z.string(), name: z.string() })),
  packages: z.array(CatalogPackageSchema),
  sources: z.array(CatalogSourceSchema),
  /** True when nothing personal is known and the lists are the editor defaults. */
  coldStart: z.boolean(),
});
export type CatalogSuggestions = z.infer<typeof CatalogSuggestionsSchema>;

export const OnboardingInputSchema = z.object({
  interests: z.array(z.string().max(40)).max(20).default([]),
  district: z.string().max(32).optional(),
  packageIds: z.array(z.string().max(40)).max(10).default([]),
});
export type OnboardingInput = z.infer<typeof OnboardingInputSchema>;
export const OnboardingResultSchema = z.object({
  added: z.array(z.object({ kind: FollowSchema.shape.kind, ref: z.string() })),
  skipped: FollowPackageResultSchema.shape.skipped,
  totalFollows: z.number().int().nonnegative(),
});
export type OnboardingResult = z.infer<typeof OnboardingResultSchema>;

/** "Benim Ada'm": the followed publishers/topics/packages/districts/categories of this device, resolved for display. */
export const MyAdaSchema = z.object({
  sources: z.array(CatalogSourceSchema),
  topics: z.array(CatalogTopicRefSchema),
  districts: z.array(z.object({ id: z.string(), name: z.string() })),
  categories: z.array(z.object({ slug: CategorySchema, name: z.string() })),
  /** progress per package so the UI can show "tamam / eksik" */
  packages: z.array(
    z.object({
      package: CatalogPackageSchema,
      followed: z.number().int().nonnegative(),
      total: z.number().int().positive(),
      complete: z.boolean(),
    }),
  ),
  mutes: z.array(MuteSchema),
  followCount: z.number().int().nonnegative(),
});
export type MyAda = z.infer<typeof MyAdaSchema>;
