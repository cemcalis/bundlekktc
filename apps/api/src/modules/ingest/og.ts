import {
  type HostLimiter,
  LruCache,
  parseMetaRobots,
  parseXRobotsTag,
  type RobotsClient,
  type SafeFetchOptions,
  safeFetch,
} from "../../lib";
import { ogImageFromHtml } from "./normalize/image";
import { canonicalUrl } from "./normalize/url";

export interface OgFetcherDeps {
  robots: RobotsClient;
  limiter?: HostLimiter;
  fetcher?: typeof safeFetch;
  fetchOptions?: Partial<SafeFetchOptions>;
}

/**
 * og:image fallback for feeds without images (PIO, haberkibris, ...). Rate-limited through the shared
 * per-host limiter, robots.txt aware, honours noimageindex / max-image-preview:none, results (including
 * misses) cached for 24 h. Only the first 300 KB of the page are read; the page itself is never stored.
 */
export class OgImageFetcher {
  private cache = new LruCache<string, string | null>({ max: 5000, ttlMs: 24 * 3600_000 });
  constructor(private deps: OgFetcherDeps) {}

  async fetch(articleUrl: string): Promise<string | null> {
    return this.cache.getOrLoad(articleUrl, () => this.load(articleUrl));
  }

  private async load(url: string): Promise<string | null> {
    const d = this.deps;
    try {
      const pol = await d.robots.policy(url);
      if (!pol.allowed) return null;
      if (pol.crawlDelay) d.limiter?.setCrawlDelay(new URL(url).hostname, pol.crawlDelay);
      const r = await (d.fetcher ?? safeFetch)(url, {
        headers: { accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1" },
        timeoutMs: 12_000,
        maxBytes: 300 * 1024,
        allowedContentTypes: ["text/html", "application/xhtml"],
        ...(d.limiter ? { limiter: d.limiter } : {}),
        ...d.fetchOptions,
      });
      if (!r.ok) return null;
      const html = r.text();
      const dir = parseMetaRobots(html);
      const hdr = parseXRobotsTag(r.headers["x-robots-tag"]);
      if (
        dir.noimageindex ||
        hdr.noimageindex ||
        dir.noai ||
        hdr.noai ||
        /max-image-preview\s*:\s*none/i.test(html.slice(0, 20000))
      )
        return null;
      const og = ogImageFromHtml(html);
      return og ? canonicalUrl(og, r.finalUrl) : null;
    } catch {
      return null;
    }
  }
}
