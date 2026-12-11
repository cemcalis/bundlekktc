/**
 * Exact-duplicate URL handling. `urlKey` collapses the cosmetic variants publishers and aggregators produce for
 * ONE document: scheme, www./m./amp. hosts, /amp suffixes, ?amp=1, utm_*, trailing slash, index.html, fragments,
 * param order. Two different URLs with the same key are the same document. Id-bearing query params (p, id, newsid,
 * haber, a, ...) are kept because on many Kibris portals the query IS the path.
 */
const TRACKING = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "yclid",
  "twclid",
  "igshid",
  "igsh",
  "mc_cid",
  "mc_eid",
  "ref",
  "ref_src",
  "ref_url",
  "referrer",
  "source",
  "_ga",
  "_gl",
  "spm",
  "cmpid",
  "campaign",
  "share",
  "amp",
  "amp_js_v",
  "outputtype",
  "output",
  "from",
  "ito",
  "xtor",
  "ocid",
  "mbid",
  "sr_share",
]);

const isTracking = (k: string) => {
  const n = k.toLowerCase();
  return n.startsWith("utm_") || n.startsWith("pk_") || n.startsWith("mtm_") || TRACKING.has(n);
};

const HOST_PREFIX = /^(?:www\d?|m|mobile|amp|amp-?cdn|i)\./;

/** Stable key for a document URL, or null when `raw` is not an http(s) URL. */
export function urlKey(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  let host = u.hostname.toLowerCase();
  while (HOST_PREFIX.test(host)) host = host.replace(HOST_PREFIX, "");
  // Google AMP cache: https://example-com.cdn.ampproject.org/c/s/example.com/path
  const cache = /\/(?:c|v|i)\/(?:s\/)?([^/]+\.[^/]+)(\/.*)?$/.exec(u.pathname);
  if (host.endsWith("ampproject.org") && cache?.[1]) {
    host = cache[1].toLowerCase().replace(/^www\./, "");
    u.pathname = cache[2] ?? "/";
  }
  let path = u.pathname
    .replace(/\/+/g, "/")
    .replace(/\/(?:amp|amp\.html|index\.html?|index\.php)$/i, "")
    .replace(/\.amp(\.html?)?$/i, "$1")
    .replace(/^\/amp\//i, "/");
  path = path.length > 1 ? path.replace(/\/+$/, "") : path;
  const params = [...u.searchParams].filter(([k]) => !isTracking(k)).sort(([a], [b]) => a.localeCompare(b));
  const q = params.map(([k, v]) => `${k}=${v}`).join("&");
  return `${host}${path.toLowerCase()}${q ? `?${q}` : ""}`;
}

export const sameDocument = (a: string, b: string): boolean => {
  const x = urlKey(a);
  return x !== null && x === urlKey(b);
};

/** File name of an image URL without size suffixes (-300x200, _thumb, @2x) or query: "same photo" weak signal. */
export function imageKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const file = (u.pathname.split("/").pop() ?? "").toLowerCase();
  const stem = file
    .replace(/\.(jpe?g|png|webp|avif|gif)$/i, "")
    .replace(
      /[-_](\d{2,4}x\d{2,4}|thumb(nail)?|small|medium|large|big|orig(inal)?|scaled|cropped|\d{3,4})$/i,
      "",
    )
    .replace(/@\dx$/i, "");
  // generic CMS names (image, photo, 1, default) carry no identity
  if (stem.length < 8 || /^(image|photo|foto|resim|default|noimage|placeholder|logo)/.test(stem)) return null;
  return stem;
}
