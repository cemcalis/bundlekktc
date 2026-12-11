import { z } from "zod";
import { KKTC_TIME_ZONE } from "../constants/time";
import { CategorySchema, IsoDateSchema, RegionSchema, SourceIdSchema } from "./common";

export const SOURCE_KINDS = [
  "newspaper",
  "portal",
  "agency",
  "tv",
  "radio",
  "official",
  "municipality",
  "university",
  "sports-body",
  "magazine",
  "blog",
] as const;
export const FEED_TYPES = ["rss", "atom", "jsonfeed", "wp-json", "sitemap-news", "html"] as const;
export const IMAGE_STRATEGIES = [
  "enclosure",
  "media:content",
  "media:thumbnail",
  "content-html",
  "og:image",
  "wp-embed",
] as const;
/** CONTENT-POLICY §2.8 plus the BRIEF §12 values. Ordered from least to most permissive. */
export const REUSE_LEVELS = [
  "forbidden",
  "link-only",
  "snippet+link",
  "snippet+ai+link",
  "snippet+ai+social",
  "full-licensed",
] as const;
export type ReuseLevel = (typeof REUSE_LEVELS)[number];

const legacyReuse: Record<string, ReuseLevel> = {
  "headline+link": "link-only",
  "headline-only": "link-only",
  snippet: "snippet+link",
};

const isoDay = IsoDateSchema.nullable();
const nullableBool = z.boolean().nullable();

export const HtmlAdapterSchema = z.object({
  listUrl: z.string().url(),
  itemSelector: z.string(),
  titleSelector: z.string().nullable().default(null),
  linkSelector: z.string(),
  imageSelector: z.string().nullable().default(null),
  dateSelector: z.string().nullable().default(null),
  /** Unicode tokens as in the catalog ("dd.MM.yyyy - HH:mm:ss"). */
  dateFormat: z.string().nullable().default(null),
  /** Zone-less local dates are interpreted in this zone (default KKTC). */
  dateTimeZone: z.string().default(KKTC_TIME_ZONE),
});

export const FeedConfigSchema = z.object({
  url: z.string().url(),
  type: z.enum(FEED_TYPES),
  /** Taxonomy slug, or null to let the classifier decide. */
  category: CategorySchema.nullable().default(null),
  label: z.string().default("Ana akış"),
  intervalMin: z.number().int().min(5).max(1440).default(30),
  encoding: z.string().default("utf-8"),
  html: HtmlAdapterSchema.nullable().default(null),
  /** Keep at most the newest N items per fetch (feeds with hundreds of archive items). */
  maxItems: z.number().int().min(1).max(200).default(40),
  /** Drop items older than this (pinned/old items inside feeds). */
  maxAgeDays: z.number().int().min(1).max(365).default(14),
  /** Zone for zone-less dates in RSS/HTML; RFC-822 offsets always win. */
  dateTimeZone: z.string().default(KKTC_TIME_ZONE),
  /** Cut the response after the first occurrence (e.g. "</rss>" for feeds with trailing junk). */
  truncateAfter: z.string().nullable().default(null),
  /** Fetch og:image from the article page when the feed gives no image (needs images.ogImage). */
  ogImageFallback: z.boolean().default(false),
  enabled: z.boolean().default(true),
});
export type FeedConfig = z.infer<typeof FeedConfigSchema>;

export const ImagePolicySchema = z.object({
  inFeed: z.boolean().default(true),
  strategy: z.enum(IMAGE_STRATEGIES).default("enclosure"),
  /** Serve through the signed proxy (only feed-supplied images). */
  proxy: z.boolean().default(true),
  /** Allow og:image fetched from the article page (CONTENT-POLICY §4.2). */
  ogImage: z.boolean().default(false),
  /** Allow the publisher photo on social cards / OG previews (needs written permission). */
  social: z.boolean().default(false),
});

export const LicenseSchema = z.object({
  reuse: z.enum(REUSE_LEVELS).default("snippet+link"),
  /** AI input allowed: none | excerpt (headline+excerpt) | article-text (private fetched text). */
  aiProcessing: z.enum(["none", "excerpt", "article-text"]).default("none"),
  socialImages: z.boolean().default(false),
  robotsAllowsFeeds: z.boolean().default(false),
  robotsCheckedAt: isoDay.default(null),
  tosReviewed: z.boolean().default(false),
  tosReviewedAt: isoDay.default(null),
  /** robots.txt Content-Signal: `ai-train=no` etc. aiTrain=false restricts use to reference only. */
  contentSignal: z
    .object({
      aiTrain: nullableBool.default(null),
      search: nullableBool.default(null),
      aiInput: nullableBool.default(null),
    })
    .default({ aiTrain: null, search: null, aiInput: null }),
  tdmReservation: z.boolean().default(false),
  noSnippet: z.boolean().default(false),
  maxSnippet: z.number().int().nullable().default(null),
  crawlDelaySec: z.number().min(0).max(120).nullable().default(null),
  /** Host sits behind a bot challenge (Cloudflare): treated as unavailable, never bypassed. */
  botChallenged: z.boolean().default(false),
  fullTextLicenseRef: z.string().nullable().default(null),
  notes: z.string().default(""),
});

export const ContentPolicySchema = z.object({
  mode: z.enum(["summary", "synthesis", "full"]).default("summary"),
  fetchArticleForAI: z.boolean().default(false),
  fullTextLicenseRef: z.string().nullable().default(null),
});

export const VerifiedSchema = z.object({
  at: IsoDateSchema.nullable().default(null),
  httpStatus: z.number().int().nullable().default(null),
  items: z.number().int().nullable().default(null),
  newestItemAt: z.string().nullable().default(null),
  notes: z.string().default(""),
});

const SocialHandleSchema = z.string().nullable().default(null);

const SourceConfigBase = z.object({
  id: SourceIdSchema,
  name: z.string().min(1),
  shortName: z.string().min(1),
  region: RegionSchema.default("kktc"),
  country: z.string().default("KKTC"),
  lang: z.string().min(2).max(5).default("tr"),
  kind: z.enum(SOURCE_KINDS).default("portal"),
  homepage: z.string().url(),
  enabled: z.boolean().default(false),
  weight: z.number().min(0.1).max(1).default(0.5),
  defaultCategory: CategorySchema.default("gundem"),
  feeds: z.array(FeedConfigSchema).default([]),
  images: ImagePolicySchema.default(() => ImagePolicySchema.parse({})),
  license: LicenseSchema.default(() => LicenseSchema.parse({})),
  content: ContentPolicySchema.default(() => ContentPolicySchema.parse({})),
  verified: VerifiedSchema.default(() => VerifiedSchema.parse({})),
  social: z
    .object({ instagram: SocialHandleSchema, facebook: SocialHandleSchema, x: SocialHandleSchema })
    .default({ instagram: null, facebook: null, x: null }),
  logoUrl: z.string().nullable().default(null),
  /** Where this entry came from: baseline catalog, owner user.json, or admin UI. */
  origin: z.enum(["catalog", "user", "admin"]).default("catalog"),
});

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Normalizes the legacy BRIEF §12 / catalog shape (no `content`, no `aiProcessing`, `headline+link`
 * reuse, tosReviewed without a date, Content-Signal only in notes) to the unified shape. Pure and
 * idempotent: normalizing an already-unified object changes nothing.
 */
export function normalizeLegacySource(raw: unknown): unknown {
  if (!isObj(raw)) return raw;
  const src: Obj = { ...raw };
  const verified = isObj(src.verified) ? src.verified : {};
  const verifiedAt = typeof verified.at === "string" ? verified.at : null;

  const lic: Obj = isObj(src.license) ? { ...src.license } : {};
  if (typeof lic.reuse === "string") lic.reuse = legacyReuse[lic.reuse] ?? lic.reuse;
  if (lic.tosReviewed === true && lic.tosReviewedAt === undefined) lic.tosReviewedAt = verifiedAt;
  if (typeof lic.robotsAllowsFeeds === "boolean" && lic.robotsCheckedAt === undefined) {
    lic.robotsCheckedAt = verifiedAt;
  }
  const notes = typeof lic.notes === "string" ? lic.notes : "";
  if (lic.contentSignal === undefined && /ai-train\s*=\s*no/i.test(notes)) {
    lic.contentSignal = {
      aiTrain: false,
      search: /search\s*=\s*yes/i.test(notes) ? true : null,
      aiInput: null,
    };
  }
  if (lic.botChallenged === undefined && /cloudflare (?:challenge|"just a moment)/i.test(notes)) {
    lic.botChallenged = true;
  }
  if (lic.aiProcessing === undefined) {
    const r = lic.reuse;
    lic.aiProcessing = r === "snippet+ai+link" || r === "snippet+ai+social" ? "excerpt" : "none";
  }
  src.license = lic;

  const images: Obj = isObj(src.images) ? { ...src.images } : {};
  if (images.ogImage === undefined && images.strategy === "og:image") images.ogImage = true;
  if (images.proxy === undefined) images.proxy = images.inFeed !== false || images.ogImage === true;
  src.images = images;

  const content: Obj = isObj(src.content) ? { ...src.content } : {};
  if (content.fullTextLicenseRef === undefined && typeof lic.fullTextLicenseRef === "string") {
    content.fullTextLicenseRef = lic.fullTextLicenseRef;
  }
  src.content = content;

  if (Array.isArray(src.feeds)) {
    src.feeds = src.feeds.map((f) => {
      if (!isObj(f)) return f;
      const feed: Obj = { ...f };
      if (feed.ogImageFallback === undefined && images.ogImage === true) feed.ogImageFallback = true;
      return feed;
    });
  }
  return src;
}

/**
 * Unified source configuration. Accepts the legacy shape via preprocess and enforces the legal
 * invariants of CONTENT-POLICY §2 / BRIEF §5.
 */
export const SourceConfigSchema = z.preprocess(
  normalizeLegacySource,
  SourceConfigBase.superRefine((s, ctx) => {
    const { reuse, aiProcessing, fullTextLicenseRef } = s.license;
    const aiByReuse =
      reuse === "snippet+ai+link" || reuse === "snippet+ai+social" || reuse === "full-licensed";
    if (aiProcessing !== "none" && !aiByReuse) {
      ctx.addIssue({
        code: "custom",
        path: ["license", "aiProcessing"],
        message: `aiProcessing=${aiProcessing} requires reuse snippet+ai+* or full-licensed (got ${reuse})`,
      });
    }
    if (
      s.content.mode === "full" &&
      (reuse !== "full-licensed" || !(s.content.fullTextLicenseRef ?? fullTextLicenseRef))
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["content", "mode"],
        message: "content.mode=full requires license.reuse=full-licensed and a fullTextLicenseRef",
      });
    }
    if (s.content.fetchArticleForAI && aiProcessing !== "article-text") {
      ctx.addIssue({
        code: "custom",
        path: ["content", "fetchArticleForAI"],
        message: "fetchArticleForAI requires license.aiProcessing=article-text",
      });
    }
    if (reuse === "forbidden" && s.enabled) {
      ctx.addIssue({ code: "custom", path: ["enabled"], message: "reuse=forbidden cannot be enabled" });
    }
    if (s.license.socialImages && reuse !== "snippet+ai+social" && reuse !== "full-licensed") {
      ctx.addIssue({
        code: "custom",
        path: ["license", "socialImages"],
        message: "socialImages requires reuse snippet+ai+social or full-licensed",
      });
    }
    s.feeds.forEach((f, i) => {
      if (f.type === "html" && !f.html) {
        ctx.addIssue({
          code: "custom",
          path: ["feeds", i, "html"],
          message: "html feeds need an html block",
        });
      }
    });
  }),
);
export type SourceConfig = z.output<typeof SourceConfigSchema>;
export type SourceConfigInput = z.input<typeof SourceConfigSchema>;

export const SourceCatalogSchema = z.array(SourceConfigSchema);

/** What the policy module derives from a SourceConfig. Gate on this, never on raw fields. */
export interface EffectiveSourcePolicy {
  /** Headline + excerpt may be stored/shown. */
  excerptAllowed: boolean;
  /** Max excerpt chars (0 for link-only). */
  excerptMax: number;
  /** Items may be sent to the LLM (headline+excerpt). */
  aiAllowed: boolean;
  /** Privately fetched article text may be sent to the LLM. */
  articleTextForAI: boolean;
  imageProxyAllowed: boolean;
  ogImageAllowed: boolean;
  socialAllowed: boolean;
  socialImagesAllowed: boolean;
  fullTextAllowed: boolean;
  fetchAllowed: boolean;
  reasons: string[];
}

export function effectiveSourcePolicy(s: SourceConfig): EffectiveSourcePolicy {
  const reasons: string[] = [];
  const lic = s.license;
  const forbidden = lic.reuse === "forbidden";
  const linkOnly = lic.reuse === "link-only";
  const aiByReuse =
    lic.reuse === "snippet+ai+link" || lic.reuse === "snippet+ai+social" || lic.reuse === "full-licensed";
  const tdmBlocked =
    lic.tdmReservation || lic.contentSignal.aiTrain === false || lic.contentSignal.aiInput === false;
  if (tdmBlocked) reasons.push("ai-reservation");
  if (!aiByReuse) reasons.push("reuse-level-without-ai");
  const aiAllowed =
    !forbidden &&
    !linkOnly &&
    aiByReuse &&
    lic.aiProcessing !== "none" &&
    !lic.tdmReservation &&
    lic.contentSignal.aiInput !== false;
  const articleTextForAI =
    aiAllowed &&
    lic.aiProcessing === "article-text" &&
    s.content.fetchArticleForAI &&
    !tdmBlocked &&
    lic.robotsAllowsFeeds;
  const excerptAllowed = !forbidden && !linkOnly && !lic.noSnippet;
  const social = !forbidden && !linkOnly && lic.reuse === "snippet+ai+social";
  return {
    excerptAllowed,
    excerptMax: excerptAllowed ? Math.min(300, lic.maxSnippet ?? 300) : 0,
    aiAllowed,
    articleTextForAI,
    imageProxyAllowed: !forbidden && !linkOnly && s.images.proxy && s.images.inFeed,
    ogImageAllowed: !forbidden && !linkOnly && s.images.ogImage,
    socialAllowed: social,
    socialImagesAllowed: social && s.images.social && lic.socialImages,
    fullTextAllowed:
      lic.reuse === "full-licensed" && s.content.mode === "full" && !!s.content.fullTextLicenseRef,
    fetchAllowed: !forbidden && !lic.botChallenged,
    reasons,
  };
}

/** Public source shape (no licensing internals, no feeds). */
export const PublicSourceSchema = z.object({
  id: SourceIdSchema,
  name: z.string(),
  shortName: z.string(),
  region: RegionSchema,
  country: z.string(),
  lang: z.string(),
  kind: z.enum(SOURCE_KINDS),
  homepage: z.string().url(),
  logoUrl: z.string().nullable(),
  defaultCategory: CategorySchema,
  weight: z.number(),
  social: z.object({
    instagram: z.string().nullable(),
    facebook: z.string().nullable(),
    x: z.string().nullable(),
  }),
  /** Link-only sources show headline and link only; clients may explain this. */
  linkOnly: z.boolean(),
  lastItemAt: z.string().nullable(),
  articleCount7d: z.number().int().nonnegative().nullable().default(null),
});
export type PublicSource = z.infer<typeof PublicSourceSchema>;
