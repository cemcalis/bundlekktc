import type { ImageCandidate, ImageKind } from "../types";
import { canonicalUrl, upgradeHttps } from "./url";

const BAD_PATH =
  /(?:^|[/_.\-@])(?:logo|logos|avatar|avatars|gravatar|sprite|sprites|favicon|icon|icons|emoji|placeholder|blank|spacer|pixel|tracking|banner-ad|ads?|button|badge|default[-_]?(?:image|thumb|img)|no[-_]?image|noimage|loading|lazy)(?:[/_.\-@]|\d|$)/i;
const BAD_HOST =
  /(?:gravatar\.com|doubleclick\.net|googlesyndication\.com|facebook\.com\/tr|pixel\.|stats\.wp\.com|wp\.com\/latex)/i;
const IMG_EXT = /\.(?:jpe?g|png|webp|avif|gif)(?:$|[?#])/i;

export interface ImageFilterOptions {
  minSize?: number;
}

/** Normalizes the URL (absolute, https upgrade) and rejects logos, avatars, sprites, tiny and data: images. */
export function acceptImage(
  c: ImageCandidate,
  base?: string,
  o: ImageFilterOptions = {},
): ImageCandidate | null {
  const raw = (c.url ?? "").trim();
  if (!raw || /^data:|^blob:|^javascript:/i.test(raw)) return null;
  const abs = canonicalUrl(encodeSpaces(raw), base);
  if (!abs) return null;
  const u = new URL(abs);
  if (BAD_HOST.test(abs) || BAD_PATH.test(u.pathname)) return null;
  if (/\.svg(?:$|[?#])/i.test(u.pathname)) return null;
  const min = o.minSize ?? 100;
  if ((c.width && c.width < min) || (c.height && c.height < min)) return null;
  // known tiny-thumbnail suffixes (WordPress size variants like -50x50, -150x150)
  const wh = /-(\d{2,4})x(\d{2,4})\.(?:jpe?g|png|webp)$/i.exec(u.pathname);
  if (wh && (Number(wh[1]) < min || Number(wh[2]) < min)) return null;
  return { ...c, url: upgradeHttps(abs) };
}

function encodeSpaces(u: string): string {
  return u.replace(/ /g, "%20");
}

export function looksLikeImageUrl(u: string): boolean {
  return (
    IMG_EXT.test(u) ||
    /\/(?:image|img|images|imagecache|uploads|upload|storage|media|wp-content|news|resim|foto)\b/i.test(u)
  );
}

const KIND_RANK: Record<ImageKind, number> = { feed: 0, "wp-embed": 1, "content-html": 2, og: 3 };

/** Ordered, de-duplicated usable images (best first, max `max`). */
export function selectImages(cands: ImageCandidate[], base?: string, max = 3): ImageCandidate[] {
  const seen = new Set<string>();
  const ok: ImageCandidate[] = [];
  for (const c of cands) {
    const a = acceptImage(c, base);
    if (!a || seen.has(a.url)) continue;
    seen.add(a.url);
    ok.push(a);
  }
  ok.sort((a, b) => {
    const k = KIND_RANK[a.kind] - KIND_RANK[b.kind];
    if (k !== 0) return k;
    return (b.width ?? 0) * (b.height ?? 1) - (a.width ?? 0) * (a.height ?? 1);
  });
  return ok.slice(0, max);
}

/** <img> candidates found in an HTML fragment (first usable one is usually the lead photo). */
export function imagesFromHtml(
  html: string | null | undefined,
  kind: ImageKind = "content-html",
): ImageCandidate[] {
  if (!html) return [];
  const out: ImageCandidate[] = [];
  const re = /<img\b[^>]*>/gi;
  let m: RegExpExecArray | null = re.exec(html);
  while (m) {
    const tag = m[0];
    const src =
      attr(tag, "data-src") ??
      attr(tag, "data-lazy-src") ??
      firstSrcset(attr(tag, "srcset")) ??
      attr(tag, "src");
    if (src) {
      const w = Number(attr(tag, "width"));
      const h = Number(attr(tag, "height"));
      out.push({
        url: decodeAttr(src),
        kind,
        width: Number.isFinite(w) && w > 0 ? w : null,
        height: Number.isFinite(h) && h > 0 ? h : null,
        alt: attr(tag, "alt") ? decodeAttr(attr(tag, "alt") as string).slice(0, 200) : null,
      });
    }
    m = re.exec(html);
  }
  return out;
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? null) : null;
}
function firstSrcset(v: string | null): string | null {
  if (!v) return null;
  const parts = v
    .split(",")
    .map((p) => p.trim().split(/\s+/))
    .filter((p) => p[0]);
  if (!parts.length) return null;
  // largest width descriptor
  parts.sort((a, b) => Number.parseInt(b[1] ?? "0", 10) - Number.parseInt(a[1] ?? "0", 10));
  return parts[0]?.[0] ?? null;
}
function decodeAttr(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&#038;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'");
}

/** og:image / twitter:image from page HTML. */
export function ogImageFromHtml(html: string): string | null {
  const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
  let twitter: string | null = null;
  for (const tag of metas) {
    const key = (attr(tag, "property") ?? attr(tag, "name") ?? "").toLowerCase();
    const content = attr(tag, "content");
    if (!content) continue;
    if (key === "og:image" || key === "og:image:url" || key === "og:image:secure_url")
      return decodeAttr(content);
    if (key === "twitter:image" || key === "twitter:image:src") twitter ??= decodeAttr(content);
  }
  return twitter;
}
