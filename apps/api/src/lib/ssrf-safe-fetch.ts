import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";
import { pipeline, type Readable } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import { Agent, request } from "undici";
import { type Decoded, decodeBody } from "./charset";
import { isBlockedIp } from "./ip-guard";
import { type Clock, sleep as realSleep, systemClock } from "./time";

export const USER_AGENT = "AdaBot/0.1 (+https://adahaber.example/bot)";

export type SafeFetchErrorCode =
  | "bad_url"
  | "bad_protocol"
  | "blocked_ip"
  | "dns"
  | "too_many_redirects"
  | "timeout"
  | "too_large"
  | "content_type"
  | "network"
  | "aborted";
export class SafeFetchError extends Error {
  constructor(
    public readonly code: SafeFetchErrorCode,
    message: string,
    public readonly url?: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "SafeFetchError";
  }
}

export type Resolver = (hostname: string) => Promise<Array<{ address: string; family: 4 | 6 }>>;
export const systemResolver: Resolver = async (h) =>
  (await dnsLookup(h, { all: true, verbatim: true })).map((r) => ({
    address: r.address,
    family: r.family as 4 | 6,
  }));

// ---------- helpers: Retry-After, conditional GET ----------
export function parseRetryAfter(v: string | undefined | null, nowMs = Date.now()): number | null {
  if (!v) return null;
  const s = v.trim();
  if (/^\d+$/.test(s)) return Number(s) * 1000;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : Math.max(0, t - nowMs);
}
export function conditionalHeaders(v: {
  etag?: string | null;
  lastModified?: string | null;
}): Record<string, string> {
  const h: Record<string, string> = {};
  if (v.etag) h["if-none-match"] = v.etag;
  if (v.lastModified) h["if-modified-since"] = v.lastModified;
  return h;
}

// ---------- per-host token bucket + crawl-delay ----------
export interface HostLimiterOptions {
  /** sustained requests/second per host (default 1) */
  ratePerSec?: number;
  /** burst capacity (default 2) */
  burst?: number;
  clock?: Clock;
  sleep?: (ms: number) => Promise<void>;
}
export class HostLimiter {
  private buckets = new Map<string, { tokens: number; last: number; nextAt: number }>();
  private crawl = new Map<string, number>();
  private rate: number;
  private burst: number;
  private clock: Clock;
  private sleep: (ms: number) => Promise<void>;
  constructor(o: HostLimiterOptions = {}) {
    this.rate = o.ratePerSec ?? 1;
    this.burst = o.burst ?? 2;
    this.clock = o.clock ?? systemClock;
    this.sleep = o.sleep ?? realSleep;
  }
  /** Crawl-delay seconds from robots.txt; enforced as minimum spacing between requests to the host. */
  setCrawlDelay(host: string, seconds: number | null | undefined): void {
    if (seconds && seconds > 0) this.crawl.set(host.toLowerCase(), seconds * 1000);
    else this.crawl.delete(host.toLowerCase());
  }
  /** Resolves when the host may be hit. Serialized per host: concurrent callers queue. */
  async acquire(host: string): Promise<void> {
    const key = host.toLowerCase();
    for (;;) {
      const now = this.clock.now();
      let b = this.buckets.get(key);
      if (!b) {
        b = { tokens: this.burst, last: now, nextAt: 0 };
        this.buckets.set(key, b);
      }
      b.tokens = Math.min(this.burst, b.tokens + ((now - b.last) / 1000) * this.rate);
      b.last = now;
      const waitSpacing = Math.max(0, b.nextAt - now);
      const waitTokens = b.tokens >= 1 ? 0 : Math.ceil(((1 - b.tokens) / this.rate) * 1000);
      const wait = Math.max(waitSpacing, waitTokens);
      if (wait <= 0) {
        b.tokens -= 1;
        b.nextAt = now + (this.crawl.get(key) ?? 0);
        return;
      }
      await this.sleep(wait);
    }
  }
}

// ---------- options / result ----------
export interface SafeFetchOptions {
  method?: "GET" | "HEAD";
  headers?: Record<string, string>;
  /** overall deadline incl. redirects (default 15000) */
  timeoutMs?: number;
  maxRedirects?: number; // default 5
  maxBytes?: number; // decompressed body cap, default 5 MiB
  /** allowed content types (prefix, case-insens., e.g. "text/html", "application/xml"); omit = any */
  allowedContentTypes?: string[];
  etag?: string | null;
  lastModified?: string | null;
  limiter?: HostLimiter;
  retry?: { retries?: number; baseMs?: number; maxMs?: number; maxRetryAfterMs?: number };
  resolver?: Resolver;
  /** override of the IP policy (default: !isBlockedIp). Tests use it to permit loopback. */
  isIpAllowed?: (ip: string) => boolean;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
}
export interface SafeFetchResult {
  url: string;
  finalUrl: string;
  status: number;
  ok: boolean;
  notModified: boolean;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
  contentType: string;
  etag?: string;
  lastModified?: string;
  redirects: string[];
  retryAfterMs: number | null;
  /** IP the final connection was pinned to */
  ip: string;
  /** decode body to text (UTF-8, windows-1254, ISO-8859-9, BOM, meta sniffing) */
  decoded(): Decoded;
  text(): string;
}

const REDIRECT = new Set([301, 302, 303, 307, 308]);
const RETRY_STATUS = new Set([429, 502, 503, 504]);

export function validateUrl(raw: string): URL {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new SafeFetchError("bad_url", `invalid url: ${raw}`, raw);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:")
    throw new SafeFetchError("bad_protocol", `protocol not allowed: ${u.protocol}`, raw);
  if (u.username || u.password) throw new SafeFetchError("bad_url", "credentials in url not allowed", raw);
  return u;
}

async function resolveSafe(u: URL, o: SafeFetchOptions): Promise<{ address: string; family: 4 | 6 }> {
  const allowed = o.isIpAllowed ?? ((ip: string) => !isBlockedIp(ip));
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (!allowed(host)) throw new SafeFetchError("blocked_ip", `blocked address ${host}`, u.href);
    return { address: host, family: isIP(host) as 4 | 6 };
  }
  let recs: Array<{ address: string; family: 4 | 6 }>;
  try {
    recs = await (o.resolver ?? systemResolver)(host);
  } catch (cause) {
    throw new SafeFetchError("dns", `dns failure for ${host}`, u.href, { cause });
  }
  if (!recs.length) throw new SafeFetchError("dns", `no addresses for ${host}`, u.href);
  // every returned address must be allowed (defeats mixed public/private answers)
  for (const r of recs)
    if (!allowed(r.address))
      throw new SafeFetchError("blocked_ip", `${host} resolves to blocked address ${r.address}`, u.href);
  return recs.find((r) => r.family === 4) ?? (recs[0] as { address: string; family: 4 | 6 });
}

function decoderFor(enc: string | undefined) {
  switch ((enc ?? "").toLowerCase().trim()) {
    case "gzip":
    case "x-gzip":
      return createGunzip();
    case "br":
      return createBrotliDecompress();
    case "deflate":
      return createInflate();
    default:
      return null;
  }
}

async function readCapped(stream: Readable, max: number, url: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let n = 0;
  try {
    for await (const c of stream) {
      const b = c as Buffer;
      n += b.length;
      if (n > max) {
        discard(stream);
        throw new SafeFetchError("too_large", `body exceeds ${max} bytes`, url);
      }
      chunks.push(b);
    }
  } catch (e) {
    if (e instanceof SafeFetchError) throw e;
    throw new SafeFetchError("network", `body read failed: ${(e as Error).message}`, url, { cause: e });
  }
  return Buffer.concat(chunks);
}

function ctAllowed(ct: string, list?: string[]): boolean {
  if (!list?.length) return true;
  const base = ct.split(";")[0]?.trim().toLowerCase() ?? "";
  return list.some(
    (a) => base === a.toLowerCase() || (a.endsWith("/*") && base.startsWith(a.slice(0, -1).toLowerCase())),
  );
}

async function oneHop(u: URL, o: SafeFetchOptions, signal: AbortSignal, maxBytes: number) {
  const ip = await resolveSafe(u, o);
  if (o.limiter) await o.limiter.acquire(u.hostname);
  const agent = new Agent({
    connections: 1,
    pipelining: 0,
    keepAliveTimeout: 1,
    connect: {
      // pin: the socket always goes to the already-validated address, never a second DNS answer
      lookup: (_h: string, opts: { all?: boolean }, cb: (...a: unknown[]) => void) =>
        opts?.all ? cb(null, [{ address: ip.address, family: ip.family }]) : cb(null, ip.address, ip.family),
    } as never,
  });
  try {
    const headers: Record<string, string> = {
      "user-agent": USER_AGENT,
      accept: "*/*",
      "accept-encoding": "gzip, br, deflate",
      ...Object.fromEntries(Object.entries(o.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v])),
      ...conditionalHeaders({ etag: o.etag, lastModified: o.lastModified }),
    };
    headers["user-agent"] = USER_AGENT; // constant UA, callers cannot override
    const res = await request(u, {
      method: o.method ?? "GET",
      headers,
      dispatcher: agent,
      signal,
      maxRedirections: 0,
    } as never);
    const rh = res.headers as Record<string, string | string[] | undefined>;
    const str = (k: string) =>
      Array.isArray(rh[k]) ? (rh[k] as string[])[0] : (rh[k] as string | undefined);
    if (REDIRECT.has(res.statusCode) || res.statusCode === 304 || (o.method ?? "GET") === "HEAD") {
      discard(res.body);
      return { status: res.statusCode, headers: rh, body: Buffer.alloc(0), ip: ip.address };
    }
    const ct = str("content-type") ?? "";
    if (res.statusCode >= 200 && res.statusCode < 300 && !ctAllowed(ct, o.allowedContentTypes)) {
      discard(res.body);
      throw new SafeFetchError("content_type", `content-type not allowed: ${ct || "(none)"}`, u.href);
    }
    const declared = Number(str("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes && !str("content-encoding")) {
      discard(res.body);
      throw new SafeFetchError("too_large", `content-length ${declared} exceeds ${maxBytes}`, u.href);
    }
    let src: Readable = res.body as unknown as Readable;
    const dec = decoderFor(str("content-encoding"));
    if (dec) src = pipeline(src, dec, () => undefined) as unknown as Readable;
    const body = await readCapped(src, maxBytes, u.href);
    return { status: res.statusCode, headers: rh, body, ip: ip.address };
  } finally {
    void agent.close().catch(() => undefined);
  }
}

export async function safeFetch(rawUrl: string, options: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const o = options;
  const maxRedirects = o.maxRedirects ?? 5;
  const maxBytes = o.maxBytes ?? 5 * 1024 * 1024;
  const timeoutMs = o.timeoutMs ?? 15_000;
  const sleep = o.sleep ?? realSleep;
  const retryCfg = { retries: 0, baseMs: 500, maxMs: 8000, maxRetryAfterMs: 30_000, ...o.retry };
  const deadline = AbortSignal.timeout(timeoutMs);
  const signal = o.signal ? AbortSignal.any([deadline, o.signal]) : deadline;
  const redirects: string[] = [];

  let attempt = 0;
  for (;;) {
    let cur = validateUrl(rawUrl);
    redirects.length = 0;
    let out: Awaited<ReturnType<typeof oneHop>>;
    try {
      for (let hop = 0; ; hop++) {
        out = await oneHop(cur, o, signal, maxBytes);
        const loc = out.headers.location;
        if (REDIRECT.has(out.status) && loc) {
          if (hop >= maxRedirects)
            throw new SafeFetchError("too_many_redirects", `more than ${maxRedirects} redirects`, rawUrl);
          const next = new URL(Array.isArray(loc) ? (loc[0] as string) : loc, cur);
          validateUrl(next.href); // protocol re-check; DNS/IP re-check happens in oneHop
          redirects.push(next.href);
          cur = next;
          continue;
        }
        break;
      }
    } catch (e) {
      const err = wrapError(e, deadline, o.signal, rawUrl);
      if (err.code === "network" || err.code === "timeout") {
        if (
          attempt < retryCfg.retries &&
          !o.signal?.aborted &&
          !(err.code === "timeout" && deadline.aborted)
        ) {
          await sleep(backoff(attempt++, retryCfg.baseMs, retryCfg.maxMs));
          continue;
        }
      }
      throw err;
    }
    const retryAfterMs = parseRetryAfter(firstHeader(out.headers["retry-after"]));
    if (RETRY_STATUS.has(out.status) && attempt < retryCfg.retries && !deadline.aborted) {
      const wait =
        retryAfterMs !== null
          ? Math.min(retryAfterMs, retryCfg.maxRetryAfterMs)
          : backoff(attempt, retryCfg.baseMs, retryCfg.maxMs);
      attempt++;
      await sleep(wait);
      continue;
    }
    return buildResult(rawUrl, cur.href, out, redirects.slice(), retryAfterMs);
  }
}

const firstHeader = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const backoff = (attempt: number, base: number, max: number) => Math.min(max, base * 2 ** attempt);

function wrapError(
  e: unknown,
  deadline: AbortSignal,
  user: AbortSignal | undefined,
  url: string,
): SafeFetchError {
  if (e instanceof SafeFetchError) return e;
  const err = e as Error & { code?: string; name?: string };
  if (
    deadline.aborted ||
    err.name === "TimeoutError" ||
    err.code === "UND_ERR_HEADERS_TIMEOUT" ||
    err.code === "UND_ERR_BODY_TIMEOUT" ||
    err.code === "UND_ERR_CONNECT_TIMEOUT"
  ) {
    return new SafeFetchError("timeout", "request timed out", url, { cause: e });
  }
  if (user?.aborted || err.name === "AbortError")
    return new SafeFetchError("aborted", "request aborted", url, { cause: e });
  return new SafeFetchError("network", `network error: ${err.message}`, url, { cause: e });
}

function buildResult(
  url: string,
  finalUrl: string,
  out: { status: number; headers: Record<string, string | string[] | undefined>; body: Buffer; ip: string },
  redirects: string[],
  retryAfterMs: number | null,
): SafeFetchResult {
  const contentType = firstHeader(out.headers["content-type"]) ?? "";
  let dec: Decoded | undefined;
  const decoded = () => (dec ??= decodeBody(out.body, contentType));
  return {
    url,
    finalUrl,
    status: out.status,
    ok: out.status >= 200 && out.status < 300,
    notModified: out.status === 304,
    headers: out.headers,
    body: out.body,
    contentType,
    etag: firstHeader(out.headers.etag),
    lastModified: firstHeader(out.headers["last-modified"]),
    redirects,
    retryAfterMs,
    ip: out.ip,
    decoded,
    text: () => decoded().text,
  };
}

/** Destroy a response stream without leaking an unhandled 'error' event. */
function discard(s: { on(e: "error", f: () => void): unknown; destroy(): unknown }): void {
  s.on("error", () => undefined);
  s.destroy();
}
