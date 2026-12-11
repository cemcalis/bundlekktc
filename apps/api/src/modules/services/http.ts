/** Fetch abstraction so adapters are testable offline. Production uses the SSRF-safe fetcher. */
import { safeFetch, USER_AGENT } from "../../lib/ssrf-safe-fetch";

export interface FetchResponse {
  status: number;
  ok: boolean;
  text: string;
  headers: Record<string, string | undefined>;
}
export interface FetchOpts {
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** Conditional request (MET Norway terms: honor Last-Modified / Expires). */
  lastModified?: string | null;
}
export type Fetcher = (url: string, opts?: FetchOpts) => Promise<FetchResponse>;

/** MET Norway requires an identifying UA with contact info; ours carries the bot page. */
export const SERVICES_UA = USER_AGENT;

export const defaultFetcher: Fetcher = async (url, opts = {}) => {
  const r = await safeFetch(url, {
    headers: { "user-agent": SERVICES_UA, accept: "*/*", ...opts.headers },
    timeoutMs: opts.timeoutMs ?? 12_000,
    maxBytes: 3 * 1024 * 1024,
    lastModified: opts.lastModified ?? null,
    retry: { retries: 1, baseMs: 400, maxMs: 2000 },
  });
  const headers: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(r.headers))
    headers[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
  return {
    status: r.status,
    ok: r.ok || r.notModified,
    text: r.notModified ? "" : r.text(),
    headers,
  };
};

export function assertOk(r: FetchResponse, what: string): void {
  if (!r.ok) throw new Error(`${what}: upstream HTTP ${r.status}`);
}
