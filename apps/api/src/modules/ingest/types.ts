import type { FeedConfig, SourceConfig } from "@ada/shared";
import type { HostLimiter, SafeFetchOptions, SafeFetchResult } from "../../lib";

export type ImageKind = "feed" | "wp-embed" | "content-html" | "og";

export interface ImageCandidate {
  url: string;
  kind: ImageKind;
  width?: number | null;
  height?: number | null;
  credit?: string | null;
  alt?: string | null;
}

/** What an adapter extracts from one feed entry. Bodies are transient: never persisted. */
export interface RawItem {
  guid: string | null;
  url: string;
  title: string;
  /** Feed description / excerpt field (HTML or text). Source of the stored excerpt. */
  descriptionHtml: string | null;
  /** Full body when the feed ships it. ONLY used to find an image; never stored or shown. */
  contentHtml: string | null;
  /** epoch ms, or null when the feed gave no usable date */
  publishedAt: number | null;
  modifiedAt: number | null;
  author: string | null;
  /** Category/tag names given by the feed for this item (free text). */
  categories: string[];
  images: ImageCandidate[];
}

export interface FeedState {
  etag?: string | null;
  lastModified?: string | null;
  contentHash?: string | null;
}

export interface FetchContext {
  source: SourceConfig;
  now: () => number;
  state: FeedState;
  limiter?: HostLimiter;
  fetchOptions?: Partial<SafeFetchOptions>;
  signal?: AbortSignal;
  /** Injectable for tests; defaults to the SSRF-safe fetch. */
  fetcher?: (url: string, opts?: SafeFetchOptions) => Promise<SafeFetchResult>;
}

export interface AdapterResult {
  items: RawItem[];
  notModified: boolean;
  httpStatus: number | null;
  etag: string | null;
  lastModified: string | null;
  contentHash: string | null;
  /** True when the body is a bot challenge (Cloudflare etc.): never bypassed. */
  challenged: boolean;
  /** Non-fatal parse observations (skipped entries, fallbacks). */
  warnings: string[];
  charset: string | null;
}

export interface SourceAdapter {
  readonly type: FeedConfig["type"];
  /** Pure: parse an already-decoded body. */
  parse(body: string, feed: FeedConfig, ctx: { source: SourceConfig; now: number }): RawItem[];
  /** HTTP + parse. */
  fetchItems(feed: FeedConfig, ctx: FetchContext): Promise<AdapterResult>;
}

export interface NormalizedImage extends ImageCandidate {
  allowed: boolean;
}

export type PublishedFlag = "clamped" | "fallback" | null;

export interface NormalizedArticle {
  guid: string | null;
  url: string;
  urlHash: string;
  title: string;
  titleFold: string;
  titleHash: string;
  excerpt: string;
  excerptFold: string;
  author: string | null;
  publishedAt: string;
  publishedFlag: PublishedFlag;
  modifiedAt: string | null;
  category: string;
  categoryConfidence: number;
  categorySource: "feed" | "item-term" | "classifier" | "default";
  lang: string;
  region: string;
  districts: string[];
  images: NormalizedImage[];
  sponsored: boolean;
  sensitiveClass: string | null;
  simhash: string;
  contentHash: string;
}

export type DropReason =
  | "no-url"
  | "no-title"
  | "too-old"
  | "bad-url"
  | "dup-title"
  | "over-cap"
  | "blocked-domain"
  | "spam";

export type IngestStatus = "ok" | "not_modified" | "error" | "blocked" | "skipped";

export interface FeedRunResult {
  sourceId: string;
  feedUrl: string;
  feedId: string | null;
  status: IngestStatus;
  httpStatus: number | null;
  itemsSeen: number;
  itemsNew: number;
  itemsUpdated: number;
  itemsDropped: number;
  nearDuplicates: number;
  dropReasons: Partial<Record<DropReason, number>>;
  flags: { clamped: number; fallbackDate: number; ogFetched: number; noImage: number };
  durationMs: number;
  error: string | null;
}
