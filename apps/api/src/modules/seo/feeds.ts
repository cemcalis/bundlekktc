import {
  brand,
  CATEGORY_BY_SLUG,
  type CategorySlug,
  effectiveSourcePolicy,
  type FeedFormat,
  isCategorySlug,
  REGION_LABELS,
  REGIONS,
  type Region,
  type SourceConfig,
  storyPath,
} from "@ada/shared";
import type { StoryRow } from "../feed/mapper";
import { StorySeen } from "../feed/seen";
import type { ModuleDeps } from "../images/deps";
import { xmlEscape } from "./sitemap";
import { cleanText, cutOnWord, laterIso } from "./text";

export interface FeedScope {
  category?: CategorySlug;
  region?: Region;
}
export interface FeedMeta {
  title: string;
  description: string;
  /** web page the feed describes */
  link: string;
  /** canonical URL of this feed document */
  self: string;
  language: string;
  updated: string;
}
export interface FeedItem {
  id: string;
  url: string;
  title: string;
  summary: string;
  published: string;
  updated: string;
  category: string;
  /** absolute image URL (JSON Feed `image`) */
  image?: string | null;
}

/** `all` | category slug | region (kktc, tr, world) -> scope; null when unknown. */
export function parseFeedScope(name: string): FeedScope | null {
  if (name === "all") return {};
  if (isCategorySlug(name)) return { category: name };
  if ((REGIONS as readonly string[]).includes(name)) return { region: name as Region };
  return null;
}

/** `gundem.rss` | `kktc.atom` | `all.json` (also `.xml` = rss) -> parsed request. */
export function parseFeedFile(file: string): { scope: FeedScope; name: string; format: FeedFormat } | null {
  const m = /^([a-z0-9-]+)\.(rss|xml|atom|json)$/.exec(file);
  if (!m) return null;
  const scope = parseFeedScope(m[1] as string);
  if (!scope) return null;
  const f = m[2] === "xml" ? "rss" : (m[2] as FeedFormat);
  return { scope, name: m[1] as string, format: f };
}

export function feedMetaFor(
  deps: Pick<ModuleDeps, "config">,
  scope: FeedScope,
  name: string,
  format: FeedFormat,
  updated: string,
): FeedMeta {
  const base = deps.config.ADA_PUBLIC_URL.replace(/\/$/, "");
  const label = scope.category
    ? CATEGORY_BY_SLUG[scope.category].tr
    : scope.region
      ? REGION_LABELS[scope.region].tr
      : "Tüm haberler";
  const ext = format === "json" ? "json" : format === "atom" ? "atom" : "rss";
  return {
    title: `${brand.name} - ${label}`,
    description: `${brand.name}: ${label} başlıkları ve AI destekli kısa özetler. ${brand.tagline_tr}`,
    link: scope.category ? `${base}/${scope.category}` : `${base}/`,
    // public path is served by the web app route /feed/[file]
    self: `${base}/feed/${name}.${ext}`,
    language: "tr",
    updated,
  };
}

interface StoryFeedRow {
  id: string;
  short_id: string;
  slug: string;
  category: string;
  original_title: string;
  neutral_title: string | null;
  first_published_at: string;
  last_published_at: string;
  updated_at: string;
  lead_article_id: string | null;
}

/** Newest indexable Stories (deduplicated, our own pages) for a scope. Summary only from gated AI text or an allowed excerpt. */
export function feedItems(deps: ModuleDeps, scope: FeedScope, limit = 50): FeedItem[] {
  const sq = deps.db.sqlite;
  const where = ["state = 'visible'", "indexable = 1"];
  const args: Array<string | number> = [];
  if (scope.category) {
    where.push("category = ?");
    args.push(scope.category);
  }
  if (scope.region) {
    where.push("region = ?");
    args.push(scope.region);
  }
  const rawRows = sq
    .prepare(
      `SELECT id, short_id, slug, category, original_title, neutral_title, first_published_at, last_published_at, updated_at, lead_article_id
       FROM stories WHERE ${where.join(" AND ")} ORDER BY last_published_at DESC LIMIT ?`,
    )
    .all(...args, limit * 2) as StoryFeedRow[];
  // one canonical URL per story: near-duplicate stories (not yet folded by clustering) never both reach a feed
  const seen = new StorySeen(deps.db);
  const rows = rawRows.filter((r) => seen.accept(r as unknown as StoryRow)).slice(0, limit);
  const base = deps.config.ADA_PUBLIC_URL.replace(/\/$/, "");
  const ai = sq.prepare(
    "SELECT output_text FROM ai_outputs WHERE subject_kind = 'story' AND subject_id = ? AND status = 'ok' AND kind = 'summary' ORDER BY created_at DESC LIMIT 1",
  );
  const lead = sq.prepare(
    "SELECT a.excerpt, s.config FROM articles a JOIN sources s ON s.id = a.source_id WHERE a.id = ?",
  );
  return rows.map((r) => {
    let summary = (ai.get(r.id) as { output_text: string | null } | undefined)?.output_text ?? "";
    if (!summary && r.lead_article_id) {
      const l = lead.get(r.lead_article_id) as { excerpt: string; config: string } | undefined;
      if (l?.excerpt) {
        try {
          if (effectiveSourcePolicy(JSON.parse(l.config) as SourceConfig).excerptAllowed) summary = l.excerpt;
        } catch {
          /* no excerpt */
        }
      }
    }
    const url = `${base}${storyPath(r.slug, r.short_id)}`;
    return {
      id: url,
      url,
      title: r.neutral_title ?? r.original_title,
      summary: cutOnWord(summary, 300),
      published: r.first_published_at,
      updated: laterIso(r.updated_at, r.last_published_at),
      category: CATEGORY_BY_SLUG[r.category as CategorySlug]?.tr ?? r.category,
    };
  });
}

const rfc822 = (iso: string) => new Date(iso).toUTCString();

export function buildRss(meta: FeedMeta, items: FeedItem[]): string {
  const x = xmlEscape;
  const body = items
    .map(
      (i) =>
        `<item><title>${x(cleanText(i.title))}</title><link>${x(i.url)}</link><guid isPermaLink="true">${x(i.id)}</guid><pubDate>${rfc822(i.published)}</pubDate><category>${x(i.category)}</category>${i.summary ? `<description>${x(i.summary)}</description>` : "<description/>"}</item>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${x(meta.title)}</title><link>${x(meta.link)}</link><description>${x(meta.description)}</description><language>${x(meta.language)}</language><lastBuildDate>${rfc822(meta.updated)}</lastBuildDate><generator>${x(brand.name)}</generator><atom:link href="${x(meta.self)}" rel="self" type="application/rss+xml"/>\n${body}\n</channel></rss>\n`;
}

export function buildAtom(meta: FeedMeta, items: FeedItem[]): string {
  const x = xmlEscape;
  const body = items
    .map(
      (i) =>
        `<entry><id>${x(i.id)}</id><title>${x(cleanText(i.title))}</title><link rel="alternate" type="text/html" href="${x(i.url)}"/><published>${new Date(i.published).toISOString()}</published><updated>${new Date(i.updated).toISOString()}</updated><category term="${x(i.category)}"/>${i.summary ? `<summary type="text">${x(i.summary)}</summary>` : ""}<author><name>${x(brand.name)}</name></author></entry>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${x(meta.language)}"><id>${x(meta.self)}</id><title>${x(meta.title)}</title><subtitle>${x(meta.description)}</subtitle><updated>${new Date(meta.updated).toISOString()}</updated><link rel="self" type="application/atom+xml" href="${x(meta.self)}"/><link rel="alternate" type="text/html" href="${x(meta.link)}"/><author><name>${x(brand.name)}</name></author>\n${body}\n</feed>\n`;
}

/** JSON Feed 1.1 (https://www.jsonfeed.org/version/1.1/). */
export function buildJsonFeed(meta: FeedMeta, items: FeedItem[]): Record<string, unknown> {
  return {
    version: "https://jsonfeed.org/version/1.1",
    title: meta.title,
    home_page_url: meta.link,
    feed_url: meta.self,
    description: meta.description,
    language: meta.language,
    authors: [{ name: brand.name }],
    items: items.map((i) => ({
      id: i.id,
      url: i.url,
      title: cleanText(i.title),
      ...(i.summary ? { summary: i.summary } : {}),
      date_published: new Date(i.published).toISOString(),
      date_modified: new Date(i.updated).toISOString(),
      tags: [i.category],
      ...(i.image ? { image: i.image } : {}),
    })),
  };
}
