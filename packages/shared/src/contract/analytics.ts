import { z } from "zod";
import type { EVENT_NAMES } from "./events";

/**
 * Analytics contract (owner: analytics module). Additive only.
 *
 * Privacy rules enforced by the server on ingestion (ARCHITECTURE section 9):
 *  - only the whitelisted prop keys below are kept, each with a strict value shape (ids, enums, small ints);
 *    free text, URLs, emails or numbers that look like phone numbers never reach storage;
 *  - `search.q` is the single exception: it is normalized (folded, <= 4 words, no digits runs / urls / @),
 *    counted only in `analytics_daily` (metric `search_query`) and never stored with an actor.
 */

/** Referrer / distribution channel classes (derived from `utm_source`, never from IP or full referrer). */
export const CHANNEL_CLASSES = ["whatsapp", "facebook", "instagram", "google", "direct", "other"] as const;
export const ChannelClassSchema = z.enum(CHANNEL_CLASSES);
export type ChannelClass = z.infer<typeof ChannelClassSchema>;

export const SHARE_TARGETS = [
  "whatsapp",
  "facebook",
  "instagram",
  "x",
  "telegram",
  "copy",
  "native",
  "other",
] as const;
export const SURFACES = [
  "home",
  "latest",
  "category",
  "topic",
  "district",
  "source",
  "search",
  "story",
  "article",
  "bookmarks",
  "for_you",
  "rehber",
  "digest",
  "push",
  "short",
  "other",
] as const;

/** Allowed prop keys per event contract: key -> shape name (validated server side). */
export const EVENT_PROP_KEYS = {
  /** story/article shortId (8 chars) or sourceId / topic slug / district id / category slug (<= 64 slug chars). */
  id: "slug",
  shortId: "shortId",
  storyId: "shortId",
  articleId: "shortId",
  sourceId: "slug",
  category: "slug",
  topic: "slug",
  district: "slug",
  surface: "surface",
  position: "position",
  target: "shareTarget",
  /** attribution: whatsapp | facebook | instagram | google | ... (classified server side, raw value not kept). */
  utm_source: "utm",
  channel: "utm",
  /** growth prompts: variant letter and placement (card | banner | sheet | note), both short slugs. */
  variant: "slug",
  placement: "slug",
  /** on/off style flags (headline toggle, expand state). */
  on: "bool",
  /** `search` only: normalized query, see header comment. */
  q: "query",
} as const;
export type EventPropKey = keyof typeof EVENT_PROP_KEYS;

export type EventName = (typeof EVENT_NAMES)[number];

/** Daily aggregate metric names written by `rollupDaily` (`search_query` is written at ingestion). */
export const METRIC_NAMES = [
  "story_view",
  "article_view",
  "source_view",
  "category_view",
  "feed_view",
  "app_open",
  "outbound_click",
  "summary_open",
  "share",
  "share_platform",
  "search",
  "search_query",
  "active_actors",
] as const;
export const MetricNameSchema = z.string().min(1).max(48);

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const DayRangeSchema = z.object({ from: ymd, to: ymd });
export type DayRange = z.infer<typeof DayRangeSchema>;

export const MetricFilterSchema = z.object({
  metric: MetricNameSchema.optional(),
  dimKind: z
    .enum(["story", "article", "category", "source", "surface", "platform", "query", "none"])
    .optional(),
  dimValue: z.string().max(64).optional(),
  channel: z.string().max(24).optional(),
});
export type MetricFilter = z.infer<typeof MetricFilterSchema>;

export const DailyMetricRowSchema = z.object({
  day: ymd,
  metric: z.string(),
  dimKind: z.string(),
  dimValue: z.string(),
  channel: z.string(),
  count: z.number().int(),
  uniques: z.number().int(),
});
export type DailyMetricRow = z.infer<typeof DailyMetricRowSchema>;

export const TopStoryRowSchema = z.object({
  shortId: z.string(),
  headline: z.string().nullable(),
  path: z.string().nullable(),
  views: z.number().int(),
  shares: z.number().int(),
  summaryOpens: z.number().int(),
});
export type TopStoryRow = z.infer<typeof TopStoryRowSchema>;

export const ChannelAttributionRowSchema = z.object({
  channel: ChannelClassSchema,
  opens: z.number().int(),
  views: z.number().int(),
  shares: z.number().int(),
  uniques: z.number().int(),
});
export type ChannelAttributionRow = z.infer<typeof ChannelAttributionRowSchema>;
