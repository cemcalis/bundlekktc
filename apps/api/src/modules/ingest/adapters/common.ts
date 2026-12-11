import { createHash } from "node:crypto";
import type { FeedConfig } from "@ada/shared";
import { conditionalHeaders, SafeFetchError, safeFetch } from "../../../lib";
import { normalizeCharset } from "../../../lib/charset";
import type { AdapterResult, FetchContext, ImageCandidate, SourceAdapter } from "../types";

export const MAX_BODY_BYTES = 6 * 1024 * 1024;

export class FeedFetchError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number | null,
    readonly challenged = false,
    readonly retryAfterMs: number | null = null,
  ) {
    super(message);
    this.name = "FeedFetchError";
  }
}

const CHALLENGE_RE =
  /just a moment|cf-chl|challenge-platform|attention required|enable javascript and cookies|ddos protection by/i;

/** Cloudflare/WAF bot challenge detector. We never try to get past one. */
export function isBotChallenge(status: number, headers: Record<string, unknown>, body: string): boolean {
  if (String(headers["cf-mitigated"] ?? "").toLowerCase() === "challenge") return true;
  const head = body.slice(0, 4000);
  if ((status === 403 || status === 429 || status === 503) && CHALLENGE_RE.test(head)) return true;
  if (status === 200 && /^\s*<!doctype html/i.test(head) && /just a moment\.\.\./i.test(head)) return true;
  return false;
}

export interface FetchedBody {
  text: string;
  charset: string;
  httpStatus: number;
  etag: string | null;
  lastModified: string | null;
  contentHash: string;
  contentType: string;
  finalUrl: string;
  headers: Record<string, string | string[] | undefined>;
}

export type FetchBodyOutcome =
  | ({ notModified: false } & FetchedBody)
  | { notModified: true; httpStatus: 304 };

/** One conditional GET with encoding handling and challenge detection. Throws FeedFetchError. */
export async function fetchBody(
  url: string,
  feed: Pick<FeedConfig, "encoding"> | null,
  ctx: FetchContext,
  accept = "application/rss+xml, application/atom+xml, application/xml, application/json, text/xml, text/html;q=0.5, */*;q=0.1",
  useState = true,
): Promise<FetchBodyOutcome> {
  const fetcher = ctx.fetcher ?? safeFetch;
  let res: Awaited<ReturnType<typeof safeFetch>>;
  try {
    res = await fetcher(url, {
      headers: {
        accept,
        "accept-language": "tr,en;q=0.8",
        ...(useState ? conditionalHeaders(ctx.state) : {}),
      },
      timeoutMs: 20_000,
      maxBytes: MAX_BODY_BYTES,
      maxRedirects: 5,
      ...(ctx.limiter ? { limiter: ctx.limiter } : {}),
      ...(ctx.signal ? { signal: ctx.signal } : {}),
      retry: { retries: 1, baseMs: 800, maxMs: 4000 },
      ...ctx.fetchOptions,
    });
  } catch (e) {
    if (e instanceof SafeFetchError) throw new FeedFetchError(`${e.code}: ${e.message}`, null);
    throw e;
  }
  if (res.notModified) return { notModified: true, httpStatus: 304 };
  if (!res.ok) {
    const sample = res.status >= 400 ? res.body.subarray(0, 4000).toString("utf8") : "";
    const challenged = isBotChallenge(res.status, res.headers, sample);
    throw new FeedFetchError(
      challenged ? `bot challenge (HTTP ${res.status}); source marked unavailable` : `HTTP ${res.status}`,
      res.status,
      challenged,
      res.retryAfterMs,
    );
  }
  const dec = res.decoded();
  let text = dec.text;
  let charset = dec.charset;
  const want = normalizeCharset(feed?.encoding);
  if (want && want !== "utf-8" && want !== charset && (dec.source === "utf8" || dec.source === "fallback")) {
    try {
      text = new TextDecoder(want).decode(res.body);
      charset = want;
    } catch {
      /* unknown label: keep the sniffed decoding */
    }
  }
  if (isBotChallenge(res.status, res.headers, text)) {
    throw new FeedFetchError(
      "bot challenge page served with HTTP 200; source marked unavailable",
      res.status,
      true,
    );
  }
  return {
    notModified: false,
    text,
    charset,
    httpStatus: res.status,
    etag: res.etag ?? null,
    lastModified: res.lastModified ?? null,
    contentHash: createHash("sha1").update(res.body).digest("hex"),
    contentType: res.contentType,
    finalUrl: res.finalUrl,
    headers: res.headers,
  };
}

/** Builds an adapter from a pure parser: HTTP, notModified/hash short-circuit and result shaping. */
export function makeAdapter(
  type: SourceAdapter["type"],
  parse: SourceAdapter["parse"],
  opts: { accept?: string; prepare?: (text: string, feed: FeedConfig) => string } = {},
): SourceAdapter {
  return {
    type,
    parse,
    async fetchItems(feed, ctx): Promise<AdapterResult> {
      const out = await fetchBody(feed.url, feed, ctx, opts.accept);
      if (out.notModified) {
        return {
          items: [],
          notModified: true,
          httpStatus: 304,
          etag: ctx.state.etag ?? null,
          lastModified: ctx.state.lastModified ?? null,
          contentHash: ctx.state.contentHash ?? null,
          challenged: false,
          warnings: [],
          charset: null,
        };
      }
      const unchanged = !!ctx.state.contentHash && ctx.state.contentHash === out.contentHash;
      const body = opts.prepare ? opts.prepare(out.text, feed) : out.text;
      const items = unchanged ? [] : parse(body, feed, { source: ctx.source, now: ctx.now() });
      return {
        items,
        notModified: unchanged,
        httpStatus: out.httpStatus,
        etag: out.etag,
        lastModified: out.lastModified,
        contentHash: out.contentHash,
        challenged: false,
        warnings: [],
        charset: out.charset,
      };
    },
  };
}

export const MAX_CONTENT_CHARS = 40_000;
export const clip = (s: string | null | undefined, n = MAX_CONTENT_CHARS): string | null =>
  s ? (s.length > n ? s.slice(0, n) : s) : null;

export function dedupeCandidates(c: ImageCandidate[]): ImageCandidate[] {
  const seen = new Set<string>();
  return c.filter((x) => (seen.has(x.url) ? false : (seen.add(x.url), true)));
}

/** Apply `truncateAfter` (feeds with trailing junk) when configured. */
export function applyTruncateAfter(text: string, feed: FeedConfig): string {
  if (!feed.truncateAfter) return text;
  const i = text.indexOf(feed.truncateAfter);
  return i >= 0 ? text.slice(0, i + feed.truncateAfter.length) : text;
}
