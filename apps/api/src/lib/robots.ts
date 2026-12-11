import { LruCache } from "./cache";
import { type SafeFetchOptions, safeFetch, USER_AGENT } from "./ssrf-safe-fetch";
import type { Clock } from "./time";

export const BOT_TOKEN = "adabot";

// ---------------- robots.txt parsing ----------------
export interface RobotsRule {
  allow: boolean;
  path: string;
}
export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  crawlDelay: number | null;
  contentSignal: ContentSignal;
}
export interface ParsedRobots {
  groups: RobotsGroup[];
  sitemaps: string[];
}
export function parseRobots(text: string): ParsedRobots {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let cur: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of text.replace(/^﻿/, "").split(/\r?\n|\r/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim().toLowerCase();
    const val = line.slice(i + 1).trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], rules: [], crawlDelay: null, contentSignal: {} };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (key === "sitemap") {
      if (val) sitemaps.push(val);
      continue;
    }
    if (!cur) continue;
    if (key === "allow" || key === "disallow") cur.rules.push({ allow: key === "allow", path: val });
    else if (key === "crawl-delay") {
      const n = Number(val);
      if (Number.isFinite(n) && n >= 0) cur.crawlDelay = n;
    } else if (key === "content-signal")
      cur.contentSignal = { ...cur.contentSignal, ...parseContentSignal(val) };
  }
  return { groups, sitemaps };
}
/** Most specific group: longest agent token contained in the UA product name; else "*". */
export function selectGroup(p: ParsedRobots, ua: string): RobotsGroup | null {
  const product = (ua.toLowerCase().split(/[\s/]/)[0] ?? "").trim();
  let best: RobotsGroup | null = null;
  let bestLen = -1;
  for (const g of p.groups) {
    for (const a of g.agents) {
      if (a === "*") {
        if (bestLen < 0 && !best) {
          best = g;
          bestLen = 0;
        }
      } else if (a && product.includes(a) && a.length > bestLen) {
        best = g;
        bestLen = a.length;
      }
    }
  }
  return best;
}
function patternToRegex(path: string): RegExp {
  const anchored = path.endsWith("$");
  const body = (anchored ? path.slice(0, -1) : path)
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}
export function groupAllows(g: RobotsGroup | null, pathAndQuery: string): boolean {
  if (!g) return true;
  let bestLen = -1;
  let allow = true;
  for (const r of g.rules) {
    if (r.path === "") continue; // empty Disallow = allow all; empty Allow = ignored
    if (!patternToRegex(r.path).test(pathAndQuery)) continue;
    const len = r.path.length;
    if (len > bestLen || (len === bestLen && r.allow)) {
      bestLen = len;
      allow = r.allow;
    }
  }
  return allow;
}

// ---------------- directive parsing ----------------
export interface ContentSignal {
  aiTrain?: boolean;
  aiInput?: boolean;
  search?: boolean;
}
/** Content-Signal: ai-train=no, search=yes, ai-input=no */
export function parseContentSignal(v: string | string[] | undefined | null): ContentSignal {
  const out: ContentSignal = {};
  const s = Array.isArray(v) ? v.join(",") : (v ?? "");
  for (const part of s.split(",")) {
    const [k, val] = part.split("=").map((x) => x.trim().toLowerCase());
    if (!k || (val !== "yes" && val !== "no")) continue;
    const b = val === "yes";
    if (k === "ai-train") out.aiTrain = b;
    else if (k === "ai-input") out.aiInput = b;
    else if (k === "search") out.search = b;
  }
  return out;
}
export interface RobotsDirectives {
  noindex: boolean;
  nofollow: boolean;
  noai: boolean;
  noimageai: boolean;
  noarchive: boolean;
  nosnippet: boolean;
  noimageindex: boolean;
  /** -1 = unlimited, null = unspecified */
  maxSnippet: number | null;
}
const emptyDirectives = (): RobotsDirectives => ({
  noindex: false,
  nofollow: false,
  noai: false,
  noimageai: false,
  noarchive: false,
  nosnippet: false,
  noimageindex: false,
  maxSnippet: null,
});
function applyTokens(d: RobotsDirectives, tokens: string): void {
  for (const t of tokens.split(",")) {
    const tok = t.trim().toLowerCase();
    if (!tok) continue;
    if (tok === "none") {
      d.noindex = true;
      d.nofollow = true;
    } else if (tok === "noindex") d.noindex = true;
    else if (tok === "nofollow") d.nofollow = true;
    else if (tok === "noai") d.noai = true;
    else if (tok === "noimageai") d.noimageai = true;
    else if (tok === "noarchive") d.noarchive = true;
    else if (tok === "nosnippet") d.nosnippet = true;
    else if (tok === "noimageindex") d.noimageindex = true;
    else {
      const m = /^max-snippet\s*:\s*(-?\d+)$/.exec(tok);
      if (m) {
        const n = Number(m[1]);
        d.maxSnippet = d.maxSnippet === null ? n : minSnippet(d.maxSnippet, n);
      }
    }
  }
}
const minSnippet = (a: number, b: number) => (a < 0 ? b : b < 0 ? a : Math.min(a, b));
const UA_PREFIX = /^\s*([a-z0-9_.-]+)\s*:\s*(.*)$/i;
const KNOWN_DIRECTIVE =
  /^(none|noindex|nofollow|noai|noimageai|noarchive|nosnippet|noimageindex|max-[a-z-]+|unavailable_after|notranslate|all|indexifembedded)$/i;
/** X-Robots-Tag: values may be "googlebot: noindex" (UA-scoped) or global. Applies global + AdaBot-scoped. */
export function parseXRobotsTag(v: string | string[] | undefined | null, ua = BOT_TOKEN): RobotsDirectives {
  const d = emptyDirectives();
  const values = Array.isArray(v) ? v : v ? [v] : [];
  for (const val of values) {
    const m = UA_PREFIX.exec(val);
    const prefix = m?.[1]?.toLowerCase();
    if (m && prefix && !KNOWN_DIRECTIVE.test(prefix) && !/^max-snippet$/i.test(prefix)) {
      if (prefix === ua || prefix === "*") applyTokens(d, m[2] as string);
      continue;
    }
    applyTokens(d, val);
  }
  return d;
}
/** <meta name="robots|adabot|ai" content="..."> */
export function parseMetaRobots(html: string, ua = BOT_TOKEN): RobotsDirectives {
  const d = emptyDirectives();
  const head = html.slice(0, 200_000);
  for (const tag of head.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = /\bname\s*=\s*["']?([\w-]+)/i.exec(tag)?.[1]?.toLowerCase();
    if (name !== "robots" && name !== ua) continue;
    const content = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const c = content?.[1] ?? content?.[2] ?? content?.[3];
    if (c) applyTokens(d, c);
  }
  return d;
}
export function mergeDirectives(...ds: RobotsDirectives[]): RobotsDirectives {
  const o = emptyDirectives();
  for (const d of ds) {
    o.noindex ||= d.noindex;
    o.nofollow ||= d.nofollow;
    o.noai ||= d.noai;
    o.noimageai ||= d.noimageai;
    o.noarchive ||= d.noarchive;
    o.nosnippet ||= d.nosnippet;
    o.noimageindex ||= d.noimageindex;
    if (d.maxSnippet !== null)
      o.maxSnippet = o.maxSnippet === null ? d.maxSnippet : minSnippet(o.maxSnippet, d.maxSnippet);
  }
  return o;
}

// ---------------- policy ----------------
export interface RobotsPolicy {
  /** robots.txt allows fetching this URL for our UA */
  allowed: boolean;
  /** seconds, or null */
  crawlDelay: number | null;
  /** false = forbidden (Content-Signal ai-train=no or noai); null = unspecified */
  aiTrain: boolean | null;
  aiInput: boolean | null;
  search: boolean | null;
  noarchive: boolean;
  noai: boolean;
  noimageai: boolean;
  nosnippet: boolean;
  noindex: boolean;
  maxSnippet: number | null;
  /** how robots.txt was obtained */
  robotsStatus: "ok" | "missing" | "unreachable" | "none";
  sitemaps: string[];
}
export interface PageSignals {
  /** response headers of the fetched resource (X-Robots-Tag, Content-Signal) */
  headers?: Record<string, string | string[] | undefined>;
  html?: string;
}
export function derivePolicy(
  base: {
    allowed: boolean;
    crawlDelay: number | null;
    signal: ContentSignal;
    robotsStatus: RobotsPolicy["robotsStatus"];
    sitemaps: string[];
  },
  page: PageSignals = {},
): RobotsPolicy {
  const h = page.headers ?? {};
  const hdr = (k: string) => h[k] ?? h[k.toLowerCase()];
  const dir = mergeDirectives(
    parseXRobotsTag(hdr("x-robots-tag")),
    page.html ? parseMetaRobots(page.html) : emptyDirectives(),
  );
  const sig: ContentSignal = { ...base.signal, ...parseContentSignal(hdr("content-signal")) };
  const aiTrain = dir.noai ? false : (sig.aiTrain ?? null);
  const aiInput = dir.noai ? false : (sig.aiInput ?? null);
  return {
    allowed: base.allowed,
    crawlDelay: base.crawlDelay,
    aiTrain,
    aiInput,
    search: sig.search ?? null,
    noarchive: dir.noarchive,
    noai: dir.noai,
    noimageai: dir.noimageai,
    nosnippet: dir.nosnippet,
    noindex: dir.noindex,
    maxSnippet: dir.nosnippet ? 0 : dir.maxSnippet,
    robotsStatus: base.robotsStatus,
    sitemaps: base.sitemaps,
  };
}

// ---------------- client with per-host cache ----------------
interface CacheEntry {
  parsed: ParsedRobots | null;
  status: RobotsPolicy["robotsStatus"];
}
export interface RobotsClientOptions {
  ttlMs?: number; // default 1h
  failureTtlMs?: number; // default 10 min for unreachable
  clock?: Clock;
  fetchOptions?: SafeFetchOptions;
  userAgent?: string;
  /** default: safeFetch */
  fetcher?: typeof safeFetch;
}
export class RobotsClient {
  private cache: LruCache<string, CacheEntry>;
  private ttl: number;
  private failTtl: number;
  private fetchOptions: SafeFetchOptions;
  private fetcher: typeof safeFetch;
  readonly ua: string;
  constructor(o: RobotsClientOptions = {}) {
    this.ttl = o.ttlMs ?? 3_600_000;
    this.failTtl = o.failureTtlMs ?? 600_000;
    this.cache = new LruCache({ max: 2000, ttlMs: this.ttl, ...(o.clock ? { clock: o.clock } : {}) });
    this.fetchOptions = { maxBytes: 512 * 1024, timeoutMs: 10_000, maxRedirects: 5, ...o.fetchOptions };
    this.fetcher = o.fetcher ?? safeFetch;
    this.ua = o.userAgent ?? USER_AGENT;
  }
  private async load(origin: string): Promise<CacheEntry> {
    return this.cache.getOrLoad(origin, async () => {
      let entry: CacheEntry;
      try {
        const r = await this.fetcher(`${origin}/robots.txt`, {
          ...this.fetchOptions,
          headers: { accept: "text/plain,*/*;q=0.5" },
        });
        if (r.ok) entry = { parsed: parseRobots(r.text()), status: "ok" };
        else if (r.status >= 400 && r.status < 500)
          entry = { parsed: null, status: "missing" }; // RFC 9309: unavailable => allow all
        else entry = { parsed: null, status: "unreachable" };
      } catch {
        entry = { parsed: null, status: "unreachable" };
      }
      if (entry.status === "unreachable") this.cache.set(origin, entry, this.failTtl);
      return entry;
    });
  }
  /** Full policy for a URL (fetches robots.txt when not cached). Pass fetched page signals to include X-Robots-Tag/meta. */
  async policy(url: string, page: PageSignals = {}, ua = this.ua): Promise<RobotsPolicy> {
    const u = new URL(url);
    const entry = await this.load(u.origin);
    const group = entry.parsed ? selectGroup(entry.parsed, ua) : null;
    const allowed = entry.status === "unreachable" ? false : groupAllows(group, u.pathname + u.search);
    return derivePolicy(
      {
        allowed,
        crawlDelay: group?.crawlDelay ?? null,
        signal: group?.contentSignal ?? {},
        robotsStatus: entry.status,
        sitemaps: entry.parsed?.sitemaps ?? [],
      },
      page,
    );
  }
  async isAllowed(url: string, ua = this.ua): Promise<boolean> {
    return (await this.policy(url, {}, ua)).allowed;
  }
  async crawlDelay(url: string, ua = this.ua): Promise<number | null> {
    return (await this.policy(url, {}, ua)).crawlDelay;
  }
  invalidate(origin?: string): void {
    if (origin) this.cache.delete(origin);
    else this.cache.clear();
  }
}
