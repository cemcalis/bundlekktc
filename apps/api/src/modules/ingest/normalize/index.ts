import {
  type CategorySlug,
  type EffectiveSourcePolicy,
  effectiveSourcePolicy,
  type FeedConfig,
  foldTr,
  isCategorySlug,
  type SourceConfig,
} from "@ada/shared";
import { truncateWords } from "../../../lib";
import type { DropReason, NormalizedArticle, NormalizedImage, RawItem } from "../types";
import {
  classifyCategory,
  detectPlaces,
  detectSensitive,
  looksLikeSpam,
  looksSponsored,
  mapFeedTerms,
} from "./classify";
import { simhash64 } from "./dedupe";
import { imagesFromHtml, selectImages } from "./image";
import { cleanExcerptText, cleanTitle, detectLanguage } from "./text";
import { canonicalUrl, sha1, urlHash } from "./url";

export * from "./classify";
export * from "./dedupe";
export * from "./image";
export * from "./text";
export * from "./url";

export interface NormalizeContext {
  source: SourceConfig;
  feed: FeedConfig;
  /** epoch ms "now" (injectable) */
  now: number;
  policy?: EffectiveSourcePolicy;
}

export type NormalizeResult = { ok: true; article: NormalizedArticle } | { ok: false; reason: DropReason };

/** Municipalities, universities, official bodies and sports federations publish a few items a week. */
export const LOW_FREQUENCY_KINDS: ReadonlySet<string> = new Set([
  "official",
  "municipality",
  "university",
  "sports-body",
]);

const MIN_VALID_DATE = Date.UTC(2005, 0, 1);
const FUTURE_SLACK_MS = 5 * 60_000;

export function normalizeItem(raw: RawItem, ctx: NormalizeContext): NormalizeResult {
  const { source, feed, now } = ctx;
  const policy = ctx.policy ?? effectiveSourcePolicy(source);

  const url = canonicalUrl(raw.url, feed.url);
  if (!url) return { ok: false, reason: raw.url ? "bad-url" : "no-url" };

  const title = cleanTitle(raw.title, {
    sourceNames: [source.name, source.shortName, new URL(source.homepage).hostname],
  });
  if (!title) return { ok: false, reason: "no-title" };

  let excerpt = "";
  if (policy.excerptAllowed && policy.excerptMax > 0) {
    excerpt = cleanExcerptText(raw.descriptionHtml);
    excerpt = dropLeadingTitle(excerpt, title);
    if (foldTr(excerpt) === foldTr(title)) excerpt = "";
    excerpt = truncateWords(excerpt, policy.excerptMax);
  }
  if (looksLikeSpam(title, excerpt)) return { ok: false, reason: "spam" };

  // ---- dates ----
  let publishedMs = raw.publishedAt;
  let publishedFlag: NormalizedArticle["publishedFlag"] = null;
  if (publishedMs === null || !Number.isFinite(publishedMs) || publishedMs < MIN_VALID_DATE) {
    publishedMs = now;
    publishedFlag = "fallback";
  } else if (publishedMs > now + FUTURE_SLACK_MS) {
    publishedMs = now;
    publishedFlag = "clamped";
  }
  const maxAgeDays = LOW_FREQUENCY_KINDS.has(source.kind) ? Math.max(feed.maxAgeDays, 45) : feed.maxAgeDays;
  if (publishedFlag === null && now - publishedMs > maxAgeDays * 86_400_000) {
    return { ok: false, reason: "too-old" };
  }
  let modifiedMs = raw.modifiedAt;
  if (modifiedMs !== null && (modifiedMs > now + FUTURE_SLACK_MS || modifiedMs < MIN_VALID_DATE))
    modifiedMs = null;

  const lang = detectLanguage(`${title}. ${excerpt}`, source.lang);
  const titleFold = foldTr(title);
  const excerptFold = foldTr(excerpt);

  // ---- category ----
  const cls = classifyCategory(title, excerpt);
  const termCat = mapFeedTerms(raw.categories);
  let category: CategorySlug = source.defaultCategory;
  let categorySource: NormalizedArticle["categorySource"] = "default";
  let categoryConfidence = 0;
  const feedCat = feed.category && isCategorySlug(feed.category) ? feed.category : null;
  if (feedCat && feedCat !== "gundem") {
    category = feedCat;
    categorySource = "feed";
    categoryConfidence = 1;
  } else if (termCat && termCat !== "gundem") {
    category = termCat;
    categorySource = "item-term";
    categoryConfidence = 0.9;
  } else if (cls.category && cls.confidence >= 0.5) {
    category = cls.category;
    categorySource = "classifier";
    categoryConfidence = cls.confidence;
  } else if (feedCat) {
    category = feedCat;
    categorySource = "feed";
    categoryConfidence = 0.5;
  } else if (termCat) {
    category = termCat;
    categorySource = "item-term";
    categoryConfidence = 0.5;
  }

  // ---- images ----
  const rawCands = [
    ...raw.images,
    ...imagesFromHtml(raw.descriptionHtml),
    ...(raw.contentHtml ? imagesFromHtml(raw.contentHtml).slice(0, 4) : []),
  ];
  const images: NormalizedImage[] = selectImages(rawCands, url).map((c) => ({
    ...c,
    allowed: c.kind === "og" ? policy.ogImageAllowed : policy.imageProxyAllowed,
  }));

  const author = raw.author ? cleanTitle(raw.author).slice(0, 120) || null : null;

  return {
    ok: true,
    article: {
      guid: raw.guid ? raw.guid.trim().slice(0, 500) || null : null,
      url,
      urlHash: urlHash(url),
      title,
      titleFold,
      titleHash: sha1(titleFold.replace(/[^a-z0-9]+/g, "")),
      excerpt,
      excerptFold,
      author,
      publishedAt: new Date(publishedMs).toISOString(),
      publishedFlag,
      modifiedAt: modifiedMs ? new Date(modifiedMs).toISOString() : null,
      category,
      categoryConfidence,
      categorySource,
      lang,
      region: source.region,
      districts: detectPlaces(title, excerpt),
      images,
      sponsored: looksSponsored(title, raw.categories),
      sensitiveClass: detectSensitive(title, excerpt),
      simhash: simhash64(`${titleFold} ${excerptFold}`),
      contentHash: sha1(`${title}\n${excerpt}`),
    },
  };
}

function dropLeadingTitle(excerpt: string, title: string): string {
  const e = foldTr(excerpt);
  const t = foldTr(title).replace(/…$/, "");
  if (t.length >= 15 && e.startsWith(t) && excerpt.length - title.length >= 25) {
    return excerpt.slice(title.replace(/…$/, "").length).replace(/^[\s:.\-–—|]+/, "");
  }
  return excerpt;
}
