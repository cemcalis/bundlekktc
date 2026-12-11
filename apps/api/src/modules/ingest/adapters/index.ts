import type { FeedConfig } from "@ada/shared";
import type { SourceAdapter } from "../types";
import { atomAdapter, rssAdapter } from "./feed-xml";
import { htmlAdapter } from "./html";
import { jsonFeedAdapter } from "./jsonfeed";
import { sitemapNewsAdapter } from "./sitemap-news";
import { wpJsonAdapter } from "./wp-json";

export const ADAPTERS: Record<FeedConfig["type"], SourceAdapter> = {
  rss: rssAdapter,
  atom: atomAdapter,
  jsonfeed: jsonFeedAdapter,
  "wp-json": wpJsonAdapter,
  "sitemap-news": sitemapNewsAdapter,
  html: htmlAdapter,
};

export function getAdapter(type: FeedConfig["type"]): SourceAdapter {
  return ADAPTERS[type];
}

export * from "./common";
export { parseRssLike } from "./feed-xml";
export { parseDateWithFormat, parseHtmlList, parseRelativeTime, parseSelector, styleUrl } from "./html";
export { parseJsonFeed } from "./jsonfeed";
export { parseSitemapNews } from "./sitemap-news";
export { parseWpJson } from "./wp-json";
