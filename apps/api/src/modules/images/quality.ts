/**
 * Hero-image quality gate. A story card or story hero must be a real news photo: never a source logo, a ministry
 * crest, a favicon, a chart/infographic on a white page, or the placeholder a CMS re-uses for every story.
 *
 * Three independent signals (cheapest first):
 *  1. URL words (logo, amblem, placeholder ...) and size/aspect from the stored dimensions.
 *  2. "Generic image": the same file is attached to 3+ different stories (a CMS fallback / site banner).
 *  3. Pixels: a downsampled copy is "graphic" when it is mostly white page or only a few flat colours. This is run
 *     when the proxy first fetches an image (computeImageMeta -> `graphic`; the image is then set allowed = 0) and,
 *     for images that were processed before this gate existed, on the stored thumbhash (a 32 px preview).
 *
 * Pure functions here; the DB part is `loadGenericUrls` (cached).
 */
import type Database from "better-sqlite3";
import { thumbHashToRGBA } from "thumbhash";

export interface GraphicStats {
  /** share of near-white pixels (alpha composited on white) */
  white: number;
  /** distinct 4-bit-per-channel colours that cover at least 0.4% of the pixels */
  palette: number;
  /** share of the most common colour bucket */
  top: number;
  /** share of the three most common colour buckets */
  top3: number;
}

/** RGBA (any size, ideally <= 100 px) -> colour statistics. Transparent pixels count as white. */
export function graphicStats(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  whiteFrom = 238,
): GraphicStats {
  const n = Math.max(1, width * height);
  let white = 0;
  const buckets = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const a = (rgba[i * 4 + 3] ?? 255) / 255;
    const r = Math.round((rgba[i * 4] ?? 0) * a + 255 * (1 - a));
    const g = Math.round((rgba[i * 4 + 1] ?? 0) * a + 255 * (1 - a));
    const b = Math.round((rgba[i * 4 + 2] ?? 0) * a + 255 * (1 - a));
    if (r >= whiteFrom && g >= whiteFrom && b >= whiteFrom) white++;
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    buckets.set(k, (buckets.get(k) ?? 0) + 1);
  }
  const counts = [...buckets.values()].sort((x, y) => y - x);
  return {
    white: white / n,
    palette: counts.filter((c) => c / n >= 0.004).length,
    top: (counts[0] ?? 0) / n,
    top3: ((counts[0] ?? 0) + (counts[1] ?? 0) + (counts[2] ?? 0)) / n,
  };
}

/** Logo / crest / document page / flat graphic (calibrated on 110 real KKTC + Turkey news images, see docs). */
export function looksGraphic(s: GraphicStats): boolean {
  if (s.white >= 0.45) return true; // artwork on a white page
  if (s.top >= 0.5 && s.palette <= 24) return true; // artwork on one flat colour
  return s.white >= 0.2 && s.top3 >= 0.6 && s.palette <= 30; // screenshot / logo on pale ground
}

/**
 * The thumbhash is a blurred 32 px preview (white ink halos wash out), so only a looser white-page rule is reliable
 * there: >= 65% of pixels at 215+ per channel (the Sağlık Bakanlığı crest scores 0.71, real photos < 0.6).
 */
export function thumbhashLooksGraphic(thumbhash: string | null | undefined): boolean {
  if (!thumbhash) return false;
  try {
    const { w, h, rgba } = thumbHashToRGBA(Buffer.from(thumbhash, "base64"));
    return graphicStats(rgba, w, h, 215).white >= 0.65;
  } catch {
    return false;
  }
}

const URL_WORDS =
  /(?:^|[/_.\-@])(?:logo|logos|logosu|amblem|arma|armasi|kurumsal|favicon|icon|icons|placeholder|varsayilan|default|noimage|no[-_]?image|haber[-_]?yok|adsiz[-_]?tasarim|untitled|haber[-_]?fotografi|banner|avatar|profil|profile|sprite|blank|spacer|seffaf|transparent|og[-_]?default|share[-_]?default)(?:[/_.\-@]|\d|$)/i;

export const stripQuery = (u: string): string => u.split("?")[0] ?? u;

export interface HeroCandidate {
  original_url: string;
  width: number | null;
  height: number | null;
  thumbhash: string | null;
}

/** Why an image must not be the hero of a card or story; null when it is acceptable. */
export function heroRejectReason(img: HeroCandidate, generic: ReadonlySet<string>): string | null {
  let path = img.original_url;
  try {
    path = decodeURIComponent(new URL(img.original_url).pathname);
  } catch {
    /* keep raw */
  }
  if (URL_WORDS.test(path)) return "url-word";
  if (generic.has(stripQuery(img.original_url))) return "generic";
  const { width: w, height: h } = img;
  if (w && h) {
    if (w < 320 || h < 180) return "small";
    const ratio = w / h;
    if (ratio > 3 || ratio < 0.45) return "aspect";
  }
  if (thumbhashLooksGraphic(img.thumbhash)) return "graphic";
  return null;
}

const genericCache = new WeakMap<object, { at: number; urls: Set<string> }>();
const GENERIC_TTL_MS = 10 * 60_000;

/** Original URLs (query stripped) attached to 3+ different stories: site banners, CMS placeholders, crests. */
export function loadGenericUrls(sqlite: Database.Database, now = Date.now()): Set<string> {
  const hit = genericCache.get(sqlite);
  if (hit && now - hit.at < GENERIC_TTL_MS) return hit.urls;
  const urls = new Set<string>();
  try {
    const rows = sqlite
      .prepare(
        `SELECT substr(i.original_url, 1, instr(i.original_url || '?', '?') - 1) AS u
         FROM article_images i JOIN story_articles sa ON sa.article_id = i.article_id
         GROUP BY u HAVING COUNT(DISTINCT sa.story_id) >= 3`,
      )
      .all() as { u: string }[];
    for (const r of rows) urls.add(stripQuery(r.u));
  } catch {
    /* tables missing in minimal test databases: nothing is generic */
  }
  genericCache.set(sqlite, { at: now, urls });
  return urls;
}
