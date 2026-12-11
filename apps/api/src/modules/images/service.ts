import { createHash } from "node:crypto";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ImageRef } from "@ada/shared";
import { HostLimiter, SafeFetchError, type SafeFetchOptions, safeFetch } from "../../lib/ssrf-safe-fetch";
import type { ModuleDeps } from "./deps";
import { type CacheMeta, DiskImageCache } from "./disk-cache";
import { computeImageMeta, ImageBusy, ImageRejected, renderVariant, Semaphore } from "./process";
import { imageSecretOf, variantUrl } from "./sign";
import { IMAGE_WIDTHS, type ImageFormat, snapWidth } from "./sizes";

const DEFAULT_CACHE_DIR = fileURLToPath(new URL("../../../data/cache/img", import.meta.url));
const SENSITIVE_BLUR = new Set(["graphic", "sexual", "minor", "self-harm", "disaster"]);
const env = (k: string, d: number) => {
  const v = Number(process.env[k]);
  return Number.isFinite(v) && v > 0 ? v : d;
};

export interface ImageServiceOptions {
  cacheDir?: string;
  maxCacheBytes?: number;
  ttlMs?: number;
  maxSourceBytes?: number;
  fetchTimeoutMs?: number;
  concurrency?: number;
  maxQueue?: number;
  /** Extra safeFetch options (tests permit loopback with `isIpAllowed`). */
  fetch?: Partial<SafeFetchOptions>;
}
let overrides: ImageServiceOptions = {};
/** Test hook: options applied to services created afterwards. */
export function setImageServiceOverrides(o: ImageServiceOptions): void {
  overrides = o;
  services = new WeakMap();
}

export interface ImageRow {
  id: string;
  articleId: string | null;
  originalUrl: string;
  kind: string;
  width: number | null;
  height: number | null;
  thumbhash: string | null;
  dominantColor: string | null;
  credit: string | null;
  alt: string | null;
  isPrimary: boolean;
  purged: boolean;
  /** passes every runtime gate (allowed verdict, source status/reuse, article state) */
  servable: boolean;
  sensitiveClass: string | null;
  sourceName: string | null;
}

interface RawRow {
  id: string;
  article_id: string | null;
  original_url: string;
  kind: string;
  width: number | null;
  height: number | null;
  thumbhash: string | null;
  dominant_color: string | null;
  credit: string | null;
  alt: string | null;
  allowed: number;
  is_primary: number;
  purged_at: string | null;
  a_state: string | null;
  sensitive_class: string | null;
  s_name: string | null;
  s_status: string | null;
  s_reuse: string | null;
  s_proxy: number | null;
}
const IMG_SELECT = `SELECT i.id, i.article_id, i.original_url, i.kind, i.width, i.height, i.thumbhash, i.dominant_color,
  i.credit, i.alt, i.allowed, i.is_primary, i.purged_at, a.state AS a_state, a.sensitive_class,
  s.name AS s_name, s.status AS s_status, s.reuse AS s_reuse, s.image_proxy AS s_proxy
  FROM article_images i JOIN articles a ON a.id = i.article_id JOIN sources s ON s.id = a.source_id`;

function toRow(r: RawRow): ImageRow {
  const sourceOk =
    r.s_status !== "taken_down" && r.s_reuse !== "forbidden" && r.s_reuse !== "link-only" && r.s_proxy !== 0;
  return {
    id: r.id,
    articleId: r.article_id,
    originalUrl: r.original_url,
    kind: r.kind,
    width: r.width,
    height: r.height,
    thumbhash: r.thumbhash,
    dominantColor: r.dominant_color,
    credit: r.credit,
    alt: r.alt,
    isPrimary: r.is_primary === 1,
    purged: r.purged_at !== null,
    servable:
      r.allowed === 1 &&
      r.purged_at === null &&
      r.a_state === "visible" &&
      sourceOk &&
      /^https?:\/\//i.test(r.original_url),
    sensitiveClass: r.sensitive_class,
    sourceName: r.s_name,
  };
}

export type VariantFailure =
  | "not_image"
  | "upstream"
  | "blocked_host"
  | "too_large"
  | "busy"
  | "decode_failed";
export class VariantError extends Error {
  constructor(
    public readonly code: VariantFailure,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "VariantError";
  }
}

const registrable = (h: string) => h.split(".").slice(-2).join(".");

export class ImageService {
  readonly cache: DiskImageCache;
  private sem: Semaphore;
  private inflight = new Map<string, Promise<{ meta: CacheMeta; data: Buffer }>>();
  private originals = new Map<string, { buf: Buffer; at: number }>();
  private hosts: { at: number; set: Set<string> } | null = null;
  private limiter = new HostLimiter({ ratePerSec: 8, burst: 12 });
  private o: Required<Omit<ImageServiceOptions, "fetch">> & { fetch: Partial<SafeFetchOptions> };

  constructor(readonly deps: ModuleDeps) {
    const x = overrides;
    this.o = {
      cacheDir: x.cacheDir ?? process.env.ADA_IMG_CACHE_DIR ?? DEFAULT_CACHE_DIR,
      maxCacheBytes: x.maxCacheBytes ?? env("ADA_IMG_CACHE_MAX_MB", 512) * 1024 * 1024,
      ttlMs: x.ttlMs ?? env("ADA_IMG_CACHE_TTL_DAYS", 30) * 86_400_000,
      maxSourceBytes: x.maxSourceBytes ?? env("ADA_IMG_MAX_SOURCE_MB", 12) * 1024 * 1024,
      fetchTimeoutMs: x.fetchTimeoutMs ?? 10_000,
      concurrency: x.concurrency ?? env("ADA_IMG_CONCURRENCY", 3),
      maxQueue: x.maxQueue ?? 48,
      fetch: x.fetch ?? {},
    };
    this.cache = new DiskImageCache({
      dir: this.o.cacheDir,
      maxBytes: this.o.maxCacheBytes,
      ttlMs: this.o.ttlMs,
      now: () => deps.clock.now(),
    });
    this.sem = new Semaphore(this.o.concurrency, this.o.maxQueue);
  }

  // ---------- lookups ----------
  getImage(id: string): ImageRow | null {
    const r = this.deps.db.sqlite.prepare(`${IMG_SELECT} WHERE i.id = ?`).get(id) as RawRow | undefined;
    return r ? toRow(r) : null;
  }
  /** Legacy `?u=` URLs and source logos: resolve an upstream URL to something we are allowed to serve. */
  resolveByUrl(url: string): ImageRow | null {
    const sqlite = this.deps.db.sqlite;
    const r = sqlite
      .prepare(
        `${IMG_SELECT} WHERE i.original_url = ? AND i.allowed = 1 AND i.purged_at IS NULL ORDER BY i.is_primary DESC LIMIT 1`,
      )
      .get(url) as RawRow | undefined;
    if (r) return toRow(r);
    const s = sqlite
      .prepare("SELECT name, status, image_proxy FROM sources WHERE logo_url = ? LIMIT 1")
      .get(url) as { name: string; status: string; image_proxy: number } | undefined;
    if (!s || s.status === "taken_down" || s.image_proxy !== 1 || !/^https?:\/\//i.test(url)) return null;
    return {
      id: `logo${createHash("sha1").update(url).digest("hex").slice(0, 20)}`,
      articleId: null,
      originalUrl: url,
      kind: "logo",
      width: null,
      height: null,
      thumbhash: null,
      dominantColor: null,
      credit: null,
      alt: s.name,
      isPrimary: false,
      purged: false,
      servable: true,
      sensitiveClass: null,
      sourceName: s.name,
    };
  }

  /** Hostnames of every stored, allowed image URL (cached 5 min): the fetch allowlist. */
  allowedHosts(): Set<string> {
    const now = this.deps.clock.now();
    if (this.hosts && now - this.hosts.at < 300_000) return this.hosts.set;
    const set = new Set<string>();
    const rows = this.deps.db.sqlite
      .prepare(
        "SELECT DISTINCT original_url AS u FROM article_images WHERE allowed = 1 AND purged_at IS NULL",
      )
      .all() as Array<{ u: string }>;
    for (const { u } of rows) {
      try {
        set.add(new URL(u).hostname.toLowerCase());
      } catch {
        /* skip junk */
      }
    }
    const logos = this.deps.db.sqlite
      .prepare("SELECT logo_url AS u FROM sources WHERE logo_url IS NOT NULL AND image_proxy = 1")
      .all() as Array<{ u: string }>;
    for (const { u } of logos) {
      try {
        set.add(new URL(u).hostname.toLowerCase());
      } catch {
        /* skip */
      }
    }
    this.hosts = { at: now, set };
    return set;
  }
  isHostAllowed(host: string, originHost?: string): boolean {
    const h = host.toLowerCase();
    const set = this.allowedHosts();
    if (set.has(h)) return true;
    // CDN hops inside the publisher's own registrable domain (img.example.com -> cdn.example.com)
    return !!originHost && registrable(h) === registrable(originHost.toLowerCase());
  }

  // ---------- upstream fetch ----------
  async fetchOriginal(row: Pick<ImageRow, "id" | "originalUrl">): Promise<Buffer> {
    const now = this.deps.clock.now();
    const hit = this.originals.get(row.id);
    if (hit && now - hit.at < 60_000) return hit.buf;
    let origin: URL;
    try {
      origin = new URL(row.originalUrl);
    } catch {
      throw new VariantError("blocked_host", "bad url");
    }
    // The origin URL comes from a servable stored row (its own proof of allowance); the allowlist
    // (hosts of all stored image URLs) constrains where redirects may end up.
    try {
      const res = await safeFetch(row.originalUrl, {
        timeoutMs: this.o.fetchTimeoutMs,
        maxBytes: this.o.maxSourceBytes,
        maxRedirects: 3,
        allowedContentTypes: ["image/*", "application/octet-stream", "binary/octet-stream"],
        headers: { accept: "image/avif,image/webp,image/jpeg,image/png,image/*;q=0.8" },
        limiter: this.limiter,
        retry: { retries: 1, baseMs: 300 },
        ...this.o.fetch,
      });
      if (!res.ok) throw new VariantError("upstream", `status ${res.status}`);
      const fin = new URL(res.finalUrl);
      if (!this.isHostAllowed(fin.hostname, origin.hostname))
        throw new VariantError("blocked_host", fin.hostname);
      this.originals.set(row.id, { buf: res.body, at: now });
      if (this.originals.size > 6) {
        const oldest = [...this.originals.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (oldest) this.originals.delete(oldest[0]);
      }
      return res.body;
    } catch (e) {
      if (e instanceof VariantError) throw e;
      if (e instanceof SafeFetchError) {
        throw new VariantError(
          e.code === "too_large" ? "too_large" : e.code === "blocked_ip" ? "blocked_host" : "upstream",
          e.message,
        );
      }
      throw new VariantError("upstream", e instanceof Error ? e.message : String(e));
    }
  }

  // ---------- variants ----------
  /** Cached meta only (for 304 answers without touching upstream). */
  peek(row: ImageRow, w: number, fmt: ImageFormat): Promise<CacheMeta | null> {
    return this.cache.get(row.id, DiskImageCache.tagOf(row.originalUrl), w, fmt);
  }

  async variant(
    row: ImageRow,
    w: number,
    fmt: ImageFormat,
  ): Promise<{ meta: CacheMeta; data: Buffer | null }> {
    const tag = DiskImageCache.tagOf(row.originalUrl);
    const cached = await this.cache.get(row.id, tag, w, fmt);
    if (cached?.fresh) return { meta: cached, data: null };
    const key = `${row.id}|${tag}|${w}|${fmt}`;
    let p = this.inflight.get(key);
    if (!p) {
      p = this.sem
        .run(async () => {
          const src = await this.fetchOriginal(row);
          let out: Awaited<ReturnType<typeof renderVariant>>;
          try {
            out = await renderVariant(src, w, fmt);
          } catch (e) {
            if (e instanceof ImageRejected) {
              throw new VariantError(e.reason === "not_image" ? "not_image" : "decode_failed", e.message);
            }
            throw e;
          }
          const meta = await this.cache.put(row.id, tag, w, fmt, out.data);
          if (row.articleId && (!row.thumbhash || !row.width)) void this.recordMeta(row, src);
          return { meta, data: out.data };
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    try {
      return await p;
    } catch (e) {
      if (e instanceof ImageBusy) throw new VariantError("busy");
      if (cached) return { meta: cached, data: null }; // stale-if-error
      throw e;
    }
  }

  /** Persist natural size, thumbhash, colour; a logo / crest / chart is switched off (allowed = 0) for good. */
  private persistMeta(row: ImageRow, m: Awaited<ReturnType<typeof computeImageMeta>>, at: string): void {
    this.deps.db.sqlite
      .prepare(
        "UPDATE article_images SET width = ?, height = ?, thumbhash = ?, dominant_color = ?, fetched_at = ? WHERE id = ?",
      )
      .run(m.width, m.height, m.thumbhash, m.dominantColor, at, row.id);
    if (m.graphic) {
      this.deps.db.sqlite.prepare("UPDATE article_images SET allowed = 0 WHERE id = ?").run(row.id);
      this.deps.log.info({ id: row.id, url: row.originalUrl }, "image vetted out: logo/graphic, not a photo");
    }
  }

  private async recordMeta(row: ImageRow, buf: Buffer): Promise<void> {
    try {
      this.persistMeta(row, await computeImageMeta(buf), new Date(this.deps.clock.now()).toISOString());
    } catch (e) {
      this.deps.log.debug({ err: e, id: row.id }, "image meta failed");
    }
  }

  /** Background job body: thumbhash + dominant colour + natural size for images that lack them. */
  async backfillMeta(limit = 5): Promise<{ processed: number; ok: number; failed: number }> {
    const nowIso = new Date(this.deps.clock.now()).toISOString();
    const retryBefore = new Date(this.deps.clock.now() - 6 * 3_600_000).toISOString();
    const rows = this.deps.db.sqlite
      .prepare(
        `${IMG_SELECT} LEFT JOIN (SELECT DISTINCT lead_article_id AS lid FROM stories WHERE state = 'visible') ld ON ld.lid = i.article_id
         WHERE i.allowed = 1 AND i.purged_at IS NULL AND i.thumbhash IS NULL AND i.original_url LIKE 'http%'
         AND a.state = 'visible' AND (i.fetched_at IS NULL OR i.fetched_at < ?)
         ORDER BY (ld.lid IS NOT NULL) DESC,
                  a.published_at DESC LIMIT ?`,
      )
      .all(retryBefore, limit) as RawRow[];
    let ok = 0;
    let failed = 0;
    for (const raw of rows) {
      const row = toRow(raw);
      try {
        if (!row.servable) throw new VariantError("blocked_host");
        const buf = await this.sem.run(() => this.fetchOriginal(row));
        this.persistMeta(row, await computeImageMeta(buf), nowIso);
        ok++;
      } catch (e) {
        failed++;
        this.deps.db.sqlite
          .prepare("UPDATE article_images SET fetched_at = ? WHERE id = ?")
          .run(nowIso, row.id);
        this.deps.log.debug({ err: e, id: row.id }, "image meta backfill failed");
      }
    }
    return { processed: rows.length, ok, failed };
  }
}

let services = new WeakMap<object, ImageService>();
export function getImageService(deps: ModuleDeps): ImageService {
  let s = services.get(deps.db);
  if (!s) {
    s = new ImageService(deps);
    services.set(deps.db, s);
  }
  return s;
}

// ---------- ARCHITECTURE section 6 interface ----------
const gradientDataUri = (spec: string, w: number, h: number): string => {
  const [, a = "210", b = "260"] = spec.split(":");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${Number(a) || 210} 62% 46%)"/><stop offset="1" stop-color="hsl(${Number(b) || 260} 58% 30%)"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/></svg>`; // ada-allow-color
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
};

/** Base URL of the proxy route as seen by clients (the API origin; web may rewrite /api/*). */
export const imageBaseUrl = (deps: Pick<ModuleDeps, "config">): string =>
  `${deps.config.ADA_API_URL.replace(/\/$/, "")}/v1/img`;
/** Same route under the public site origin (sitemaps / JSON-LD: images on our own domain). */
export const publicImageBaseUrl = (deps: Pick<ModuleDeps, "config">): string =>
  `${deps.config.ADA_PUBLIC_URL.replace(/\/$/, "")}/api/v1/img`;

export function widthsFor(natural: number | null): number[] {
  const cap = natural && natural > 0 ? natural : 1200;
  const list = IMAGE_WIDTHS.filter((w) => w <= cap);
  return list.length ? [...list] : [IMAGE_WIDTHS[0]];
}

export function refFromRow(
  deps: Pick<ModuleDeps, "config">,
  row: ImageRow,
  alt: string,
  opts: { base?: string; expiresAt?: number; format?: ImageFormat } = {},
): ImageRef {
  const width = row.width && row.width > 0 ? row.width : 1280;
  const height = row.height && row.height > 0 ? row.height : 720;
  const sensitive = row.sensitiveClass !== null && SENSITIVE_BLUR.has(row.sensitiveClass);
  const base = {
    width,
    height,
    thumbhash: row.thumbhash,
    dominantColor: row.dominantColor,
    alt: row.alt || alt,
    credit: row.credit ?? row.sourceName,
    sensitive,
  };
  if (row.originalUrl.startsWith("gradient:")) {
    return { ...base, src: gradientDataUri(row.originalUrl, width, height), srcset: null };
  }
  const secret = imageSecretOf(deps.config);
  const b = opts.base ?? imageBaseUrl(deps);
  const fmt = opts.format ?? "webp";
  const ws = widthsFor(row.width);
  const pick = [...ws].reverse().find((w) => w <= 800) ?? (ws[0] as number);
  const u = (w: number) => variantUrl(b, secret, row.id, w, fmt, opts.expiresAt);
  return {
    ...base,
    src: u(pick),
    srcset: ws.length > 1 ? ws.map((w) => `${u(w)} ${w}w`).join(", ") : null,
  };
}

export interface ImageRefOptions {
  base?: string;
  expiresAt?: number;
  format?: ImageFormat;
  /** Resolve exactly this stored image of the article (the caller already vetted it) instead of the primary one. */
  originalUrl?: string;
}
/** Primary allowed image of an article as a contract `ImageRef` (signed srcset), else null. */
export function imageRefFor(
  deps: ModuleDeps,
  articleId: string,
  alt: string,
  opts: ImageRefOptions = {},
): ImageRef | null {
  const rows = deps.db.sqlite
    .prepare(
      `${IMG_SELECT} WHERE i.article_id = ? AND i.allowed = 1 AND i.purged_at IS NULL${opts.originalUrl ? " AND i.original_url = ?" : ""}
       ORDER BY i.is_primary DESC, (i.kind = 'feed') DESC, COALESCE(i.width, 0) DESC LIMIT 4`,
    )
    .all(...(opts.originalUrl ? [articleId, opts.originalUrl] : [articleId])) as RawRow[];
  for (const raw of rows) {
    const row = toRow(raw);
    if (
      row.servable ||
      (row.originalUrl.startsWith("gradient:") && row.purged === false && raw.allowed === 1)
    )
      return refFromRow(deps, row, alt, opts);
  }
  return null;
}

/** Mark images purged (takedown / source removal) and delete every cached variant; returns rows purged. */
export function purgeImages(deps: ModuleDeps, scope: { sourceId?: string; articleId?: string }): number {
  if (!scope.sourceId && !scope.articleId) return 0;
  const where: string[] = [];
  const args: string[] = [];
  if (scope.articleId) {
    where.push("i.article_id = ?");
    args.push(scope.articleId);
  }
  if (scope.sourceId) {
    where.push("a.source_id = ?");
    args.push(scope.sourceId);
  }
  const ids = deps.db.sqlite
    .prepare(
      `SELECT i.id FROM article_images i JOIN articles a ON a.id = i.article_id WHERE ${where.join(" AND ")}`,
    )
    .all(...args) as Array<{ id: string }>;
  const svc = getImageService(deps);
  const now = new Date(deps.clock.now()).toISOString();
  const mark = deps.db.sqlite.prepare(
    "UPDATE article_images SET purged_at = ? WHERE id = ? AND purged_at IS NULL",
  );
  let n = 0;
  for (const { id } of ids) {
    svc.cache.purge(id);
    n += mark.run(now, id).changes;
  }
  return n;
}

export { snapWidth };
export const resolveCacheDir = () =>
  overrides.cacheDir ?? process.env.ADA_IMG_CACHE_DIR ?? join(DEFAULT_CACHE_DIR);
