import type { FeedConfig } from "@ada/shared";
import { asArray, parseFeedDate, parseXml, pick, textOf } from "../../../lib";
import type { AdapterResult, FetchContext, ImageCandidate, RawItem, SourceAdapter } from "../types";
import { applyTruncateAfter, fetchBody, makeAdapter } from "./common";

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null && !Array.isArray(v);

/** Google News sitemap (<news:news>) or plain sitemap with <lastmod>. Index files: see fetchItems. */
export function parseSitemapNews(body: string, feed: FeedConfig): RawItem[] {
  const doc = parseXml(applyTruncateAfter(body, feed));
  const urlset = doc.urlset;
  if (!isNode(urlset)) throw new Error("not a urlset sitemap");
  const out: RawItem[] = [];
  for (const u of asArray(urlset.url as unknown)) {
    if (!isNode(u)) continue;
    const news = pick(u, "news:news");
    const n = isNode(news) ? news : null;
    const title = n ? textOf(pick(n, "news:title")) : "";
    if (!title) continue; // plain sitemaps carry no headline: not usable as a news feed
    const images: ImageCandidate[] = asArray(u["image:image"] as unknown)
      .filter(isNode)
      .map(
        (im): ImageCandidate => ({
          url: textOf(im["image:loc"]).trim(),
          kind: "feed",
          credit: textOf(im["image:caption"]).trim().slice(0, 120) || null,
        }),
      )
      .filter((i) => i.url);
    const kw = n ? textOf(pick(n, "news:keywords")) : "";
    out.push({
      guid: null,
      url: textOf(u.loc).trim(),
      title,
      descriptionHtml: null,
      contentHtml: null,
      publishedAt: parseFeedDate(n ? pick(n, "news:publication_date") : undefined, {
        defaultZone: feed.dateTimeZone,
      }),
      modifiedAt: u.lastmod ? parseFeedDate(u.lastmod, { defaultZone: feed.dateTimeZone }) : null,
      author: null,
      categories: kw
        ? kw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      images,
    });
  }
  return out;
}

const base = makeAdapter("sitemap-news", (body, feed) => parseSitemapNews(body, feed), {
  accept: "application/xml, text/xml, */*;q=0.1",
});

/** Follows one level of <sitemapindex> (newest-looking children first, max 2 fetches). */
export const sitemapNewsAdapter: SourceAdapter = {
  ...base,
  async fetchItems(feed: FeedConfig, ctx: FetchContext): Promise<AdapterResult> {
    const first = await fetchBody(feed.url, feed, ctx, "application/xml, text/xml, */*;q=0.1");
    if (first.notModified) return base.fetchItems(feed, ctx);
    let doc: Record<string, unknown> | null = null;
    try {
      doc = parseXml(first.text);
    } catch {
      doc = null;
    }
    const idx = doc && isNode(doc.sitemapindex) ? doc.sitemapindex : null;
    if (!idx) return base.fetchItems(feed, ctx);
    const children = asArray(idx.sitemap as unknown)
      .filter(isNode)
      .map((s) => ({ loc: textOf(s.loc).trim(), mod: parseFeedDate(s.lastmod) ?? 0 }))
      .filter((s) => s.loc)
      .sort((a, b) => b.mod - a.mod || b.loc.localeCompare(a.loc))
      .slice(0, 2);
    const items: RawItem[] = [];
    for (const c of children) {
      const r = await fetchBody(c.loc, feed, ctx, "application/xml, text/xml, */*;q=0.1", false);
      if (!r.notModified) items.push(...parseSitemapNews(r.text, feed));
    }
    return {
      items,
      notModified: false,
      httpStatus: first.httpStatus,
      etag: first.etag,
      lastModified: first.lastModified,
      contentHash: first.contentHash,
      challenged: false,
      warnings: ["sitemap index followed"],
      charset: first.charset,
    };
  },
};
