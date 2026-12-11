import { parseFeedDate } from "../../../lib";
import type { ImageCandidate, RawItem } from "../types";
import { clip, makeAdapter } from "./common";

type J = Record<string, unknown>;
const isObj = (v: unknown): v is J => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** JSON Feed 1.x. Also tolerates WordPress-style arrays by delegating nothing: strict JSON Feed only. */
export function parseJsonFeed(body: string): RawItem[] {
  const doc = JSON.parse(body) as unknown;
  if (!isObj(doc) || !Array.isArray(doc.items)) throw new Error("not a JSON Feed (no items[])");
  const out: RawItem[] = [];
  for (const it of doc.items) {
    if (!isObj(it)) continue;
    const images: ImageCandidate[] = [];
    for (const u of [str(it.image), str(it.banner_image)]) if (u) images.push({ url: u, kind: "feed" });
    for (const a of Array.isArray(it.attachments) ? it.attachments : [])
      if (isObj(a) && str(a.mime_type).startsWith("image/") && str(a.url))
        images.push({ url: str(a.url), kind: "feed" });
    const authors = Array.isArray(it.authors) ? it.authors : isObj(it.author) ? [it.author] : [];
    const author = authors.find(isObj);
    out.push({
      guid: str(it.id) || null,
      url: str(it.url) || str(it.external_url),
      title: str(it.title),
      descriptionHtml: str(it.summary) || null,
      contentHtml: clip(str(it.content_html) || str(it.content_text)),
      publishedAt: parseFeedDate(str(it.date_published)),
      modifiedAt: it.date_modified ? parseFeedDate(str(it.date_modified)) : null,
      author: author ? str(author.name) || null : null,
      categories: Array.isArray(it.tags) ? it.tags.filter((t): t is string => typeof t === "string") : [],
      images,
    });
  }
  return out;
}

export const jsonFeedAdapter = makeAdapter("jsonfeed", (body) => parseJsonFeed(body), {
  accept: "application/feed+json, application/json;q=0.9, */*;q=0.1",
});
