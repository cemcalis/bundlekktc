import type { CategorySlug } from "./categories";

/**
 * Top-level route words the web app owns. Category slugs are also top-level (`/{category}`), so a
 * category slug may never collide with this list, and article slugs live below a category.
 */
export const RESERVED_TOP_LEVEL_WORDS = [
  "haber",
  "konu",
  "ilce",
  "kaynak",
  "arsiv",
  "ozet",
  "rehber",
  "ara",
  "ben",
  "kesfet",
  "kisa",
  "akis",
  "admin",
  "api",
  "v1",
  "en",
  "sitemaps",
  "sitemap.xml",
  "robots.txt",
  "feed",
  "rss",
  "atom",
  "feed.json",
  "ads.txt",
  "manifest.webmanifest",
  "sw.js",
  "favicon.ico",
  "og",
  "img",
  "s",
  "l",
  "bot",
  "gizlilik",
  "kullanim-kosullari",
  "kunye",
  "cerez-politikasi",
  "kvkk-aydinlatma",
  "icerik-kaldirma-ve-telif",
  "yayinci-basvuru",
  "duzeltmeler",
  "indexnow",
  "docs",
  "health",
  "ready",
  "_next",
  "static",
  "son-dakika",
  "populer",
  "one-cikanlar",
  "hakkimizda",
  "iletisim",
  "uygulama",
  "app",
  "login",
  "logout",
  "search",
  ".well-known",
  "apple-app-site-association",
  "assetlinks.json",
] as const;

export const SHORT_ID_RE = /^[0-9a-z]{8}$/;
const SLUG_ID_RE = /^(?<slug>[a-z0-9]+(?:-[a-z0-9]+)*)-(?<shortId>[0-9a-z]{8})$/;

/** Article page path: `/{category}/{slug}-{shortId}`. */
export function articlePath(category: CategorySlug, slug: string, shortId: string): string {
  return `/${category}/${slug}-${shortId}`;
}

/** Story page path: `/haber/{slug}-{shortId}`. */
export function storyPath(slug: string, shortId: string): string {
  return `/haber/${slug}-${shortId}`;
}

/** Split `{slug}-{shortId}` (the last path segment of an article/story URL). Slug may be empty-ish. */
export function parseSlugId(segment: string): { slug: string; shortId: string } | null {
  const m = SLUG_ID_RE.exec(segment);
  if (m?.groups) return { slug: m.groups.slug as string, shortId: m.groups.shortId as string };
  // A bare shortId is accepted too (API lookups).
  if (SHORT_ID_RE.test(segment)) return { slug: "", shortId: segment };
  return null;
}

export const topicPath = (slug: string) => `/konu/${slug}`;
export const districtPath = (id: string) => `/ilce/${id}`;
export const sourcePath = (id: string) => `/kaynak/${id}`;
export const archivePath = (yyyy: string, mm: string, dd: string) => `/arsiv/${yyyy}/${mm}/${dd}`;
