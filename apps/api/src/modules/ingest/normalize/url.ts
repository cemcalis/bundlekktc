import { createHash } from "node:crypto";

const TRACKING_EXACT = new Set([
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
  "_ga",
  "_gl",
  "spm",
  "cmpid",
  "campaign",
  "share",
  "amp_js_v",
]);

function isTracking(name: string): boolean {
  const n = name.toLowerCase();
  return n.startsWith("utm_") || n.startsWith("pk_") || n.startsWith("mtm_") || TRACKING_EXACT.has(n);
}

/**
 * Canonical article URL: absolute http(s), lowercase host, no fragment, no default port, no
 * tracking parameters (utm_*, fbclid, gclid, ref ...). Returns null for unusable input.
 */
export function canonicalUrl(raw: string | null | undefined, base?: string): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s, base);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!u.hostname || u.username || u.password) return null;
  u.hash = "";
  u.hostname = u.hostname.toLowerCase();
  if ((u.protocol === "http:" && u.port === "80") || (u.protocol === "https:" && u.port === "443"))
    u.port = "";
  const keep: [string, string][] = [];
  for (const [k, v] of u.searchParams) if (!isTracking(k)) keep.push([k, v]);
  u.search = "";
  for (const [k, v] of keep) u.searchParams.append(k, v);
  return u.toString();
}

/** Hash key for per-source dedupe: scheme-insensitive, trailing-slash-insensitive, param-order-insensitive. */
export function urlHash(canonical: string): string {
  const u = new URL(canonical);
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : u.pathname;
  const params = [...u.searchParams].sort(([a], [b]) => a.localeCompare(b));
  const q = params.map(([k, v]) => `${k}=${v}`).join("&");
  const key = `${u.hostname}${path}${q ? `?${q}` : ""}`;
  return createHash("sha1").update(key).digest("hex");
}

export const sha1 = (s: string): string => createHash("sha1").update(s).digest("hex");

export function upgradeHttps(url: string): string {
  return url.startsWith("http://") ? `https://${url.slice(7)}` : url;
}
