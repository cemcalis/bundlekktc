import { siteOrigin } from "./site";

export type OgKind = "story" | "article" | "category" | "rehber";

/**
 * Social card URL. The API social module renders `/og/{kind}/{id}.png`; the web app exposes the API
 * under `/api/*`, so crawlers always fetch from our own origin. `data:` or foreign URLs the API
 * may return for demo data are never used as og:image.
 */
export function ogImageUrl(kind: OgKind, id: string, origin = siteOrigin()): string {
  return `${origin}/api/og/${kind}/${encodeURIComponent(id)}.png`;
}

/** Brand fallback when a page has no dedicated card (square PNG that ships in /public). */
export function ogFallbackUrl(origin = siteOrigin()): string {
  return `${origin}/icon-512.png`;
}

/** Hero images from the proxy as absolute https URLs; anything else (data:, relative junk) is dropped. */
export function absoluteImage(src: string | null | undefined, origin = siteOrigin()): string | null {
  if (!src || src.startsWith("data:")) return null;
  if (src.startsWith("/")) return `${origin}${src}`;
  return /^https?:\/\//.test(src) ? src : null;
}
