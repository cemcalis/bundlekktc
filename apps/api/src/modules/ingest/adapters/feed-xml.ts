import type { FeedConfig } from "@ada/shared";
import {
  asArray,
  atomLink,
  attrOf,
  parseFeedDate,
  parseXml,
  pick,
  textOf,
  truncateAfterRoot,
} from "../../../lib";
import type { ImageCandidate, RawItem } from "../types";
import { applyTruncateAfter, clip, makeAdapter } from "./common";

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null && !Array.isArray(v);

const num = (v: string | undefined): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const isHttp = (u: string | undefined): u is string => !!u && /^https?:\/\//i.test(u);

function mediaImages(item: Node): ImageCandidate[] {
  const out: ImageCandidate[] = [];
  const push = (n: unknown, kind: "enclosure" | "content" | "thumb") => {
    const url = attrOf(n, "url") ?? attrOf(n, "href");
    if (!isHttp(url)) return;
    const type = (attrOf(n, "type") ?? "").toLowerCase();
    const medium = (attrOf(n, "medium") ?? "").toLowerCase();
    const looksImage = /\.(?:jpe?g|png|webp|gif|avif)(?:$|\?)/i.test(url);
    if (
      kind !== "thumb" &&
      !(type.startsWith("image/") || medium === "image" || (!type && !medium && looksImage))
    )
      return;
    out.push({
      url,
      kind: "feed",
      width: num(attrOf(n, "width")),
      height: num(attrOf(n, "height")),
      credit: null,
    });
  };
  for (const n of asArray(item.enclosure)) push(n, "enclosure");
  const groups = asArray(item["media:group"] as unknown);
  for (const src of [item, ...groups.filter(isNode)]) {
    for (const n of asArray(src["media:content"])) push(n, "content");
    for (const n of asArray(src["media:thumbnail"])) push(n, "thumb");
  }
  for (const n of asArray(item["itunes:image"])) push(n, "thumb");
  // credit from media:credit
  const credit = textOf(pick(item, "media:credit")).trim();
  if (credit && out[0]) out[0].credit = credit.slice(0, 120);
  return out;
}

function authorOf(item: Node): string | null {
  const a = pick(item, "dc:creator", "author", "creator");
  const name = isNode(a) ? textOf(pick(a, "name")) : textOf(a);
  const t = name.trim();
  if (!t || t.includes("@")) return null;
  return t;
}

function rssItem(item: Node, feed: FeedConfig): RawItem | null {
  const guidNode = item.guid;
  const guid = textOf(guidNode).trim() || null;
  let url = textOf(isNode(item.link) && !("#text" in item.link) ? atomLink(item.link) : item.link).trim();
  if (!url && guid && /^https?:\/\//i.test(guid) && attrOf(guidNode, "isPermaLink") !== "false") url = guid;
  if (!url) {
    const alt = atomLink(item["atom:link"]);
    if (alt) url = alt;
  }
  const title = textOf(item.title);
  const date = pick(item, "pubDate", "dc:date", "published", "updated", "date");
  const modified = pick(item, "atom:updated", "updated", "dcterms:modified");
  const cats = asArray(item.category as unknown)
    .map((c) => textOf(c).trim())
    .filter(Boolean);
  const dz = { defaultZone: feed.dateTimeZone };
  return {
    guid,
    url,
    title,
    descriptionHtml: textOf(item.description) || textOf(item.summary) || null,
    contentHtml: clip(textOf(pick(item, "content:encoded", "content"))),
    publishedAt: parseFeedDate(date, dz),
    modifiedAt: modified ? parseFeedDate(modified, dz) : null,
    author: authorOf(item),
    categories: cats,
    images: mediaImages(item),
  };
}

function atomEntry(e: Node, feed: FeedConfig): RawItem | null {
  const url = atomLink(e.link);
  const content = e.content;
  const dz = { defaultZone: feed.dateTimeZone };
  return {
    guid: textOf(e.id).trim() || null,
    url,
    title: textOf(e.title),
    descriptionHtml: textOf(e.summary) || null,
    contentHtml: clip(textOf(content)),
    publishedAt: parseFeedDate(pick(e, "published", "updated", "issued"), dz),
    modifiedAt: e.updated ? parseFeedDate(e.updated, dz) : null,
    author: authorOf(e),
    categories: asArray(e.category as unknown)
      .map((c) => (attrOf(c, "term") ?? attrOf(c, "label") ?? textOf(c)).trim())
      .filter(Boolean),
    images: [
      ...mediaImages(e),
      ...asArray(e.link as unknown)
        .filter((l) => attrOf(l, "rel") === "enclosure" && (attrOf(l, "type") ?? "").startsWith("image/"))
        .map((l): ImageCandidate => ({ url: attrOf(l, "href") ?? "", kind: "feed" })),
    ],
  };
}

function parseRssLike(body: string, feed: FeedConfig): RawItem[] {
  const doc = parseXml(truncateAfterRoot(applyTruncateAfter(body, feed)));
  const out: RawItem[] = [];
  const rss = doc.rss;
  const rdf = doc["rdf:RDF"];
  if (isNode(rss) || isNode(rdf)) {
    const channel = isNode(rss) ? (rss.channel as unknown) : rdf;
    const ch = asArray(channel).find(isNode) as Node | undefined;
    const rdfRoot = isNode(rdf) ? rdf : undefined;
    const items = [...asArray(ch?.item as unknown), ...asArray(rdfRoot?.item as unknown)];
    for (const it of items) if (isNode(it)) out.push(rssItem(it, feed) as RawItem);
    return out.filter((i) => i.url || i.title);
  }
  const atom = doc.feed;
  if (isNode(atom)) {
    for (const e of asArray(atom.entry as unknown)) if (isNode(e)) out.push(atomEntry(e, feed) as RawItem);
    return out.filter((i) => i.url || i.title);
  }
  throw new Error("not an RSS/Atom document");
}

export const rssAdapter = makeAdapter("rss", (body, feed) => parseRssLike(body, feed));
export const atomAdapter = makeAdapter("atom", (body, feed) => parseRssLike(body, feed));
export { parseRssLike };
