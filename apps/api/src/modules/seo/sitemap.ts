import {
  articlePath,
  brand,
  type CategorySlug,
  SITEMAP_MAX_URLS,
  type SitemapEntry,
  type SitemapIndexItem,
  type SitemapKind,
  storyPath,
} from "@ada/shared";
import type { ModuleDeps } from "../images/deps";
import { publicImageBaseUrl } from "../images/service";
import { imageSecretOf, variantUrl } from "../images/sign";
import { cleanText, laterIso } from "./text";

export const NEWS_WINDOW_MS = 48 * 3_600_000;
/** Google News sitemaps may list at most 1,000 URLs. */
export const NEWS_MAX_URLS = 1000;
export const SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
const IMAGE_NS = "http://www.google.com/schemas/sitemap-image/1.1";
const NEWS_NS = "http://www.google.com/schemas/sitemap-news/0.9";
const MAX_BYTES = 50 * 1024 * 1024;

// ---------- days (UTC) ----------
/** `20261126` or `2026-11-26` -> [startIso, endIso) of that UTC day, or null if invalid. */
export function dayRange(ymd: string): { day: string; start: string; end: string } | null {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(ymd);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(t);
  if (
    d.getUTCFullYear() !== Number(m[1]) ||
    d.getUTCMonth() !== Number(m[2]) - 1 ||
    d.getUTCDate() !== Number(m[3])
  )
    return null;
  return {
    day: `${m[1]}${m[2]}${m[3]}`,
    start: d.toISOString(),
    end: new Date(t + 86_400_000).toISOString(),
  };
}
const maxIso = (...v: Array<string | null | undefined>) => v.filter((x): x is string => !!x).reduce(laterIso);

interface ArtRow {
  id: string;
  short_id: string;
  slug: string;
  category: string;
  title: string;
  lang: string;
  published_at: string;
  modified_at: string | null;
  updated_at: string;
}
interface StoryRowS {
  short_id: string;
  slug: string;
  original_title: string;
  neutral_title: string | null;
  first_published_at: string;
  last_published_at: string;
  updated_at: string;
}
const base = (deps: Pick<ModuleDeps, "config">) => deps.config.ADA_PUBLIC_URL.replace(/\/$/, "");
const artLoc = (deps: ModuleDeps, r: ArtRow) =>
  `${base(deps)}${articlePath(r.category as CategorySlug, r.slug, r.short_id)}`;
const storyLoc = (deps: ModuleDeps, r: StoryRowS) => `${base(deps)}${storyPath(r.slug, r.short_id)}`;
const artMod = (r: ArtRow) => maxIso(r.modified_at, r.updated_at, r.published_at);
const storyMod = (r: StoryRowS) => maxIso(r.updated_at, r.last_published_at);

const ART_COLS = "id, short_id, slug, category, title, lang, published_at, modified_at, updated_at";

function heroImage(deps: ModuleDeps, articleId: string): { id: string; caption: string | null } | null {
  const r = deps.db.sqlite
    .prepare(
      `SELECT i.id, i.alt, i.original_url FROM article_images i JOIN articles a ON a.id = i.article_id
       JOIN sources s ON s.id = a.source_id
       WHERE i.article_id = ? AND i.allowed = 1 AND i.purged_at IS NULL AND i.original_url LIKE 'http%'
         AND s.status != 'taken_down' ORDER BY i.is_primary DESC, COALESCE(i.width,0) DESC LIMIT 1`,
    )
    .get(articleId) as { id: string; alt: string | null } | undefined;
  return r ? { id: r.id, caption: r.alt } : null;
}

/** Entries of one sitemap file. Only visible, indexable rows; `news` ignores `ymd` (rolling 48 h). */
export function sitemapDay(deps: ModuleDeps, kind: SitemapKind, ymd: string): SitemapEntry[] {
  const sq = deps.db.sqlite;
  if (kind === "news") {
    const since = new Date(deps.clock.now() - NEWS_WINDOW_MS).toISOString();
    const arts = sq
      .prepare(
        `SELECT ${ART_COLS} FROM articles WHERE state = 'visible' AND indexable = 1 AND published_at >= ? ORDER BY published_at DESC LIMIT ?`,
      )
      .all(since, NEWS_MAX_URLS) as ArtRow[];
    const stories = sq
      .prepare(
        `SELECT short_id, slug, original_title, neutral_title, first_published_at, last_published_at, updated_at
         FROM stories WHERE state = 'visible' AND indexable = 1 AND first_published_at >= ? ORDER BY first_published_at DESC LIMIT ?`,
      )
      .all(since, NEWS_MAX_URLS) as StoryRowS[];
    const entries: SitemapEntry[] = [
      ...arts.map((r) => ({
        loc: artLoc(deps, r),
        lastmod: artMod(r),
        news: {
          title: r.title,
          publishedAt: r.published_at,
          language: r.lang || "tr",
          publicationName: brand.name,
        },
      })),
      ...stories.map((r) => ({
        loc: storyLoc(deps, r),
        lastmod: storyMod(r),
        news: {
          title: r.neutral_title ?? r.original_title,
          publishedAt: r.first_published_at,
          language: "tr",
          publicationName: brand.name,
        },
      })),
    ];
    return entries
      .sort((a, b) => (b.news?.publishedAt ?? "").localeCompare(a.news?.publishedAt ?? ""))
      .slice(0, NEWS_MAX_URLS);
  }
  const range = dayRange(ymd);
  if (!range) return [];
  if (kind === "stories") {
    const rows = sq
      .prepare(
        `SELECT short_id, slug, original_title, neutral_title, first_published_at, last_published_at, updated_at
         FROM stories WHERE state = 'visible' AND indexable = 1 AND first_published_at >= ? AND first_published_at < ?
         ORDER BY first_published_at, short_id`,
      )
      .all(range.start, range.end) as StoryRowS[];
    return rows.map((r) => ({ loc: storyLoc(deps, r), lastmod: storyMod(r) }));
  }
  const rows = sq
    .prepare(
      `SELECT ${ART_COLS} FROM articles WHERE state = 'visible' AND indexable = 1 AND published_at >= ? AND published_at < ?
       ORDER BY published_at, short_id`,
    )
    .all(range.start, range.end) as ArtRow[];
  if (kind === "articles") return rows.map((r) => ({ loc: artLoc(deps, r), lastmod: artMod(r) }));
  // images: one <url> per page with its hero thumbnail on our own domain (stable, non-expiring signature)
  const secret = imageSecretOf(deps.config);
  const out: SitemapEntry[] = [];
  for (const r of rows) {
    const img = heroImage(deps, r.id);
    if (!img) continue;
    out.push({
      loc: artLoc(deps, r),
      lastmod: artMod(r),
      images: [
        {
          loc: variantUrl(publicImageBaseUrl(deps), secret, img.id, 1200, "webp"),
          title: cleanText(r.title).slice(0, 200),
          ...(img.caption ? { caption: cleanText(img.caption).slice(0, 300) } : {}),
        },
      ],
    });
  }
  return out;
}

export const sitemapFileName = (kind: SitemapKind, ymd?: string, part = 1) =>
  kind === "news" ? "news.xml" : `${kind}-${ymd}${part > 1 ? `-${part}` : ""}.xml`;

/** `articles-20261126-2.xml` | `news.xml` | `index.xml` (also `.json`) -> parsed request. */
export function parseSitemapFile(
  file: string,
): { kind: SitemapKind | "index"; ymd?: string; part: number; format: "xml" | "json" } | null {
  const m = /^(index|news|articles|stories|images)(?:-(\d{8})(?:-(\d{1,3}))?)?\.(xml|json)$/.exec(file);
  if (!m) return null;
  const kind = m[1] as SitemapKind | "index";
  if ((kind === "index" || kind === "news") !== !m[2]) return null;
  if (m[3] && Number(m[3]) < 2) return null;
  return {
    kind,
    ...(m[2] ? { ymd: m[2] } : {}),
    part: m[3] ? Number(m[3]) : 1,
    format: m[4] as "xml" | "json",
  };
}

/** Index of every sitemap file: one per (kind, UTC day) with content, split at 50,000 URLs, plus news. */
export function sitemapIndex(deps: ModuleDeps, maxUrls = SITEMAP_MAX_URLS): SitemapIndexItem[] {
  const sq = deps.db.sqlite;
  const b = base(deps);
  const items: SitemapIndexItem[] = [];
  const push = (kind: SitemapKind, day: string, count: number, lastmod: string) => {
    const parts = Math.max(1, Math.ceil(count / maxUrls));
    for (let p = 1; p <= parts; p++) {
      const path = `/sitemaps/${sitemapFileName(kind, day, p)}`;
      items.push({
        kind,
        path,
        loc: `${b}${path}`,
        lastmod,
        count: p < parts ? maxUrls : count - maxUrls * (parts - 1),
      });
    }
  };
  const days = (table: string, col: string, mod: string) =>
    sq
      .prepare(
        `SELECT substr(${col},1,10) AS d, COUNT(*) AS n, MAX(${mod}) AS m FROM ${table}
         WHERE state = 'visible' AND indexable = 1 GROUP BY d ORDER BY d DESC`,
      )
      .all() as Array<{ d: string; n: number; m: string }>;
  for (const r of days("articles", "published_at", "max(coalesce(modified_at, updated_at), updated_at)"))
    push("articles", r.d.replaceAll("-", ""), r.n, r.m);
  for (const r of days("stories", "first_published_at", "updated_at"))
    push("stories", r.d.replaceAll("-", ""), r.n, r.m);
  const imgDays = sq
    .prepare(
      `SELECT substr(a.published_at,1,10) AS d, COUNT(DISTINCT a.id) AS n, MAX(max(coalesce(a.modified_at, a.updated_at), a.updated_at)) AS m
       FROM articles a JOIN article_images i ON i.article_id = a.id AND i.allowed = 1 AND i.purged_at IS NULL AND i.original_url LIKE 'http%'
       WHERE a.state = 'visible' AND a.indexable = 1 GROUP BY d ORDER BY d DESC`,
    )
    .all() as Array<{ d: string; n: number; m: string }>;
  for (const r of imgDays) push("images", r.d.replaceAll("-", ""), r.n, r.m);
  const news = sitemapDay(deps, "news", "");
  if (news.length)
    items.unshift({
      kind: "news",
      path: "/sitemaps/news.xml",
      loc: `${b}/sitemaps/news.xml`,
      lastmod: news.reduce((a, e) => laterIso(e.lastmod, a), news[0]?.lastmod as string),
      count: news.length,
    });
  return items;
}

// ---------- XML builders (pure) ----------
// biome-ignore lint/suspicious/noControlCharactersInRegex: strip chars that are illegal in XML 1.0
const ILLEGAL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g;
export const xmlEscape = (s: string): string =>
  s
    .replace(ILLEGAL, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const isAbs = (u: string) => /^https?:\/\/[^\s/]+/i.test(u);

export class SitemapLimitError extends Error {}
/** Protocol checks shared by the builders and the tests. Returns human-readable problems. */
export function validateSitemapEntries(entries: SitemapEntry[], limit = SITEMAP_MAX_URLS): string[] {
  const problems: string[] = [];
  if (entries.length > limit) problems.push(`more than ${limit} URLs (${entries.length})`);
  const seen = new Set<string>();
  for (const e of entries) {
    if (!isAbs(e.loc)) problems.push(`not absolute: ${e.loc}`);
    if (e.loc.length >= 2048) problems.push(`loc too long: ${e.loc.slice(0, 60)}`);
    if (seen.has(e.loc)) problems.push(`duplicate: ${e.loc}`);
    seen.add(e.loc);
    if (Number.isNaN(Date.parse(e.lastmod))) problems.push(`bad lastmod: ${e.loc}`);
    for (const i of e.images ?? []) if (!isAbs(i.loc)) problems.push(`image not absolute: ${i.loc}`);
  }
  return problems;
}
function checked(xml: string): string {
  if (Buffer.byteLength(xml) > MAX_BYTES) throw new SitemapLimitError("sitemap exceeds 50 MB uncompressed");
  return xml;
}
function assertLimit(n: number, limit: number) {
  if (n > limit) throw new SitemapLimitError(`sitemap has ${n} URLs (max ${limit})`);
}

export function buildSitemapXml(entries: SitemapEntry[]): string {
  assertLimit(entries.length, SITEMAP_MAX_URLS);
  const hasImages = entries.some((e) => e.images?.length);
  const ns = `xmlns="${SITEMAP_NS}"${hasImages ? ` xmlns:image="${IMAGE_NS}"` : ""}`;
  const body = entries
    .map((e) => {
      const imgs = (e.images ?? [])
        .slice(0, 1000)
        .map(
          (i) =>
            `<image:image><image:loc>${xmlEscape(i.loc)}</image:loc>${i.caption ? `<image:caption>${xmlEscape(i.caption)}</image:caption>` : ""}${i.title ? `<image:title>${xmlEscape(i.title)}</image:title>` : ""}</image:image>`,
        )
        .join("");
      return `<url><loc>${xmlEscape(e.loc)}</loc><lastmod>${xmlEscape(e.lastmod)}</lastmod>${imgs}</url>`;
    })
    .join("\n");
  return checked(`${HEAD}<urlset ${ns}>\n${body}\n</urlset>\n`);
}

export function buildNewsSitemapXml(entries: SitemapEntry[]): string {
  assertLimit(entries.length, NEWS_MAX_URLS);
  const body = entries
    .filter((e) => e.news)
    .map((e) => {
      const n = e.news as NonNullable<SitemapEntry["news"]>;
      return `<url><loc>${xmlEscape(e.loc)}</loc><news:news><news:publication><news:name>${xmlEscape(n.publicationName)}</news:name><news:language>${xmlEscape(n.language)}</news:language></news:publication><news:publication_date>${xmlEscape(n.publishedAt)}</news:publication_date><news:title>${xmlEscape(n.title)}</news:title></news:news></url>`;
    })
    .join("\n");
  return checked(`${HEAD}<urlset xmlns="${SITEMAP_NS}" xmlns:news="${NEWS_NS}">\n${body}\n</urlset>\n`);
}

export function buildSitemapIndexXml(items: Array<Pick<SitemapIndexItem, "loc" | "lastmod">>): string {
  assertLimit(items.length, SITEMAP_MAX_URLS);
  const body = items
    .map((i) => `<sitemap><loc>${xmlEscape(i.loc)}</loc><lastmod>${xmlEscape(i.lastmod)}</lastmod></sitemap>`)
    .join("\n");
  return checked(`${HEAD}<sitemapindex xmlns="${SITEMAP_NS}">\n${body}\n</sitemapindex>\n`);
}
