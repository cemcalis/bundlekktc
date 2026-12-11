import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { type FeedConfig, type SourceConfig, SourceConfigSchema, slugifyTr } from "@ada/shared";
import * as cheerio from "cheerio";
import { HostLimiter, RobotsClient, type SafeFetchOptions, type SafeFetchResult, safeFetch } from "../../lib";
import { getAdapter } from "./adapters";
import { FeedFetchError, fetchBody } from "./adapters/common";
import { parseHtmlList } from "./adapters/html";
import { normalizeItem } from "./normalize";
import { imagesFromHtml } from "./normalize/image";
import { detectLanguage } from "./normalize/text";
import { checkTdm } from "./policy";
import type { RawItem } from "./types";

export interface ValidationCheck {
  name: string;
  ok: boolean;
  detail: string;
  /** informational checks never fail validation */
  info?: boolean;
}

export interface ValidationReport {
  feedUrl: string;
  type: FeedConfig["type"];
  ok: boolean;
  httpStatus: number | null;
  items: number;
  newestItemAt: string | null;
  newestAgeHours: number | null;
  imageShare: number;
  charset: string | null;
  imageStrategy: "enclosure" | "wp-embed" | "content-html" | "og:image" | null;
  checks: ValidationCheck[];
  error: string | null;
}

export interface IntakeProposal {
  source: SourceConfig;
  report: ValidationReport;
  alternatives: ValidationReport[];
  notes: string[];
}

export interface IntakeResult {
  input: string;
  homepage: string | null;
  proposal: IntakeProposal | null;
  /** every candidate that was tried, in order */
  tried: ValidationReport[];
  errors: string[];
}

export interface DiscoverOptions {
  fetcher?: (url: string, opts?: SafeFetchOptions) => Promise<SafeFetchResult>;
  fetchOptions?: Partial<SafeFetchOptions>;
  limiter?: HostLimiter;
  robots?: RobotsClient;
  now?: () => number;
  /** minimum items for a feed to validate (default 5, as in the catalog procedure) */
  minItems?: number;
  /** freshness window in hours (default 72) */
  maxAgeHours?: number;
  maxCandidates?: number;
}

const MOJIBAKE = /Ã[¼§¶–‡°]|Ä[±°Ÿ]|Å[ŸžŒ]|â€[™œ“”]|Ã\u0096|Ã\u009c/;
const COMMON_FEED_PATHS = [
  "/feed",
  "/feed/",
  "/rss",
  "/rss/",
  "/rss.xml",
  "/feed.xml",
  "/atom.xml",
  "/index.xml",
  "/rss.php",
  "/?feed=rss2",
  "/feeds/posts/default",
  "/feed.json",
  "/rss/all",
  "/haberler/rss",
];
const NEWS_SITEMAP_PATHS = [
  "/news-sitemap.xml",
  "/sitemap-news.xml",
  "/sitemap_news.xml",
  "/news_sitemap.xml",
];

function draftSource(host: string, homepage: string, lang = "tr"): SourceConfig {
  return SourceConfigSchema.parse({
    id: slugifyTr(host.replace(/^www\./, "").split(".")[0] ?? "source") || "source",
    name: host,
    shortName: host,
    homepage,
    lang,
    enabled: false,
  }) as SourceConfig;
}

/** The catalog validation procedure: HTTP 200, parses, >= N items, fresh, encoding, images, robots/TDM. */
export async function validateFeedCandidate(
  feed: FeedConfig,
  source: SourceConfig,
  o: DiscoverOptions & { robots: RobotsClient; limiter: HostLimiter },
): Promise<ValidationReport> {
  const now = (o.now ?? Date.now)();
  const rep: ValidationReport = {
    feedUrl: feed.url,
    type: feed.type,
    ok: false,
    httpStatus: null,
    items: 0,
    newestItemAt: null,
    newestAgeHours: null,
    imageShare: 0,
    charset: null,
    imageStrategy: null,
    checks: [],
    error: null,
  };
  const check = (name: string, ok: boolean, detail: string, info = false) =>
    rep.checks.push({ name, ok, detail, info });
  let items: RawItem[] = [];
  try {
    const out = await getAdapter(feed.type).fetchItems(feed, {
      source,
      now: () => now,
      state: {},
      limiter: o.limiter,
      ...(o.fetchOptions ? { fetchOptions: o.fetchOptions } : {}),
      ...(o.fetcher ? { fetcher: o.fetcher } : {}),
    });
    rep.httpStatus = out.httpStatus;
    rep.charset = out.charset;
    items = out.items;
    check("http", true, `HTTP ${out.httpStatus}`);
  } catch (e) {
    const fe = e instanceof FeedFetchError ? e : null;
    rep.httpStatus = fe?.httpStatus ?? null;
    rep.error = e instanceof Error ? e.message : String(e);
    check("http", false, rep.error);
    return rep;
  }
  check("parses", items.length > 0, `${items.length} entries`);
  rep.items = items.length;
  const min = o.minItems ?? 5;
  check("min-items", items.length >= min, `${items.length} items (need ${min})`);

  const normalized = items.flatMap((r) => {
    const n = normalizeItem(r, {
      source,
      feed: { ...feed, maxAgeDays: 365 },
      now,
    });
    return n.ok ? [n.article] : [];
  });
  const dated = items.filter((i) => i.publishedAt !== null);
  const newest = dated.reduce<number>((m, i) => Math.max(m, i.publishedAt ?? 0), 0);
  if (newest > 0) {
    rep.newestItemAt = new Date(newest).toISOString();
    rep.newestAgeHours = Math.round(((now - newest) / 3600_000) * 10) / 10;
  }
  const maxAge = o.maxAgeHours ?? 72;
  check(
    "freshness",
    newest > 0 && now - newest <= maxAge * 3600_000,
    newest > 0 ? `newest item ${rep.newestAgeHours} h old (limit ${maxAge} h)` : "no item has a usable date",
  );
  check(
    "dates",
    dated.length / Math.max(1, items.length) >= 0.8,
    `${dated.length}/${items.length} items dated`,
    true,
  );
  const titles = [...items.map((i) => i.title), ...normalized.map((n) => n.title)].join(" ");
  check(
    "encoding",
    !MOJIBAKE.test(titles),
    `charset ${rep.charset ?? "?"}${MOJIBAKE.test(titles) ? ", mojibake sequences found" : ", no mojibake"}`,
  );
  const uniq = new Set(items.map((i) => i.url)).size;
  check("unique-urls", uniq / Math.max(1, items.length) >= 0.9, `${uniq}/${items.length} unique links`, true);

  const withImg = items.filter(
    (i) =>
      i.images.length > 0 ||
      imagesFromHtml(i.descriptionHtml).length > 0 ||
      imagesFromHtml(i.contentHtml).length > 0,
  );
  const normImg = normalized.filter((n) => n.images.length > 0).length;
  rep.imageShare = items.length ? Math.round((normImg / Math.max(1, normalized.length)) * 100) / 100 : 0;
  rep.imageStrategy =
    normImg === 0
      ? null
      : items.some((i) => i.images.some((c) => c.kind === "wp-embed"))
        ? "wp-embed"
        : items.some((i) => i.images.some((c) => c.kind === "feed"))
          ? "enclosure"
          : "content-html";
  check("images", true, `${normImg}/${normalized.length} usable images (${withImg.length} raw)`, true);

  try {
    const target = feed.type === "html" ? (feed.html?.listUrl ?? feed.url) : feed.url;
    const pol = await o.robots.policy(target);
    check(
      "robots",
      pol.allowed,
      pol.allowed
        ? `allowed (${pol.robotsStatus})`
        : `robots.txt disallows or is unreachable (${pol.robotsStatus})`,
    );
    const sig = [
      pol.aiTrain === false ? "ai-train=no" : null,
      pol.noai ? "noai" : null,
      pol.crawlDelay ? `crawl-delay ${pol.crawlDelay}s` : null,
    ].filter(Boolean);
    check("policy-signals", true, sig.length ? sig.join(", ") : "none", true);
    const u = new URL(target);
    const tdm = await checkTdm(u.origin, u.pathname, (o.fetcher as typeof safeFetch) ?? safeFetch, {
      ...(o.fetchOptions ?? {}),
      limiter: o.limiter,
    } as SafeFetchOptions);
    check(
      "tdm",
      !tdm.reserved,
      tdm.reserved ? "TDM reservation present (tdmrep.json)" : "no TDM reservation",
      true,
    );
  } catch (e) {
    check("robots", false, `robots check failed: ${String(e)}`);
  }
  rep.ok = rep.checks.filter((c) => !c.info).every((c) => c.ok);
  return rep;
}

const TYPE_RANK: Record<FeedConfig["type"], number> = {
  rss: 0,
  atom: 1,
  jsonfeed: 2,
  "wp-json": 3,
  "sitemap-news": 4,
  html: 5,
};

interface PageInfo {
  finalUrl: string;
  html: string;
  title: string;
  siteName: string | null;
  lang: string | null;
  alternates: Array<{ href: string; type: FeedConfig["type"] }>;
  wpJson: string | null;
  sitemaps: string[];
}

function parseHomepage(html: string, finalUrl: string): PageInfo {
  const $ = cheerio.load(html);
  const abs = (h: string) => {
    try {
      return new URL(h, finalUrl).toString();
    } catch {
      return null;
    }
  };
  const alternates: PageInfo["alternates"] = [];
  $("link[rel~='alternate']").each((_i, el) => {
    const type = ($(el).attr("type") ?? "").toLowerCase();
    const href = abs($(el).attr("href") ?? "");
    if (!href) return;
    if (type.includes("rss")) alternates.push({ href, type: "rss" });
    else if (type.includes("atom")) alternates.push({ href, type: "atom" });
    else if (type.includes("feed+json") || type.includes("json")) alternates.push({ href, type: "jsonfeed" });
  });
  const api = $("link[rel='https://api.w.org/']").attr("href");
  const title = $("title").first().text().replace(/\s+/g, " ").trim();
  return {
    finalUrl,
    html,
    title,
    siteName: $("meta[property='og:site_name']").attr("content")?.trim() || null,
    lang: ($("html").attr("lang") ?? "").slice(0, 2).toLowerCase() || null,
    alternates,
    wpJson: api ? abs(api) : null,
    sitemaps: [],
  };
}

function guessKind(host: string, name: string): SourceConfig["kind"] {
  if (/\.gov\.|\.gov$/.test(host)) return "official";
  if (/\.edu\./.test(host)) return "university";
  if (/belediye/.test(host + name.toLowerCase())) return "municipality";
  if (/gazete|newspaper|times|post|mail/i.test(name)) return "newspaper";
  return "portal";
}

function guessRegion(host: string): SourceConfig["region"] {
  if (/\.ct\.tr$/.test(host)) return "kktc";
  if (/\.(?:com|org|net|gov|edu|k12)\.tr$/.test(host) || /\.tr$/.test(host)) return "tr";
  return "kktc";
}

function cleanSiteName(title: string, host: string): string {
  const t = title.split(/\s[-–—|:]\s/)[0]?.trim() ?? "";
  return (t.length >= 3 && t.length <= 60 ? t : host.replace(/^www\./, "")).slice(0, 80);
}

/** CSS-selector inference for sites without any feed: repeated containers holding one headline link. */
export function inferHtmlAdapter(html: string, pageUrl: string): FeedConfig | null {
  const $ = cheerio.load(html);
  const host = new URL(pageUrl).hostname;
  const sig = (el: cheerio.Cheerio<ReturnType<typeof $>[number]>): string => {
    const tag = (el.prop("tagName") as string | undefined)?.toLowerCase() ?? "div";
    const cls = (el.attr("class") ?? "")
      .split(/\s+/)
      .filter((c) => c && !/\d{3,}|active|first|last|odd|even|col-|^w-|^d-/.test(c))
      .slice(0, 2);
    return cls.length ? `${tag}.${cls.join(".")}` : tag;
  };
  const counts = new Map<string, { n: number; heading: number; img: number; time: number }>();
  const anchorOk = (a: cheerio.Cheerio<ReturnType<typeof $>[number]>) => {
    const href = a.attr("href") ?? "";
    const text = a.text().replace(/\s+/g, " ").trim();
    if (text.split(" ").length < 4 || text.length < 20) return false;
    try {
      const u = new URL(href, pageUrl);
      return (
        u.hostname === host &&
        u.pathname.length > 8 &&
        !/\/(?:kategori|category|etiket|tag|author|yazar|page|arsiv)\b/i.test(u.pathname)
      );
    } catch {
      return false;
    }
  };
  for (const el of $("li, article, div, section").toArray()) {
    const c = $(el);
    const anchors = c.find("a").filter((_i, a) => anchorOk($(a)));
    if (anchors.length < 1 || anchors.length > 3) continue;
    if (c.find("li, article").length > 3) continue;
    const s = sig(c);
    const e = counts.get(s) ?? { n: 0, heading: 0, img: 0, time: 0 };
    e.n++;
    if (c.find("h1 a, h2 a, h3 a, h4 a").length) e.heading++;
    if (c.find("img").length) e.img++;
    if (c.find("time").length) e.time++;
    counts.set(s, e);
  }
  const best = [...counts.entries()]
    .filter(([, v]) => v.n >= 5 && v.n <= 80)
    .sort((a, b) => b[1].n - a[1].n)[0];
  if (!best) return null;
  const [itemSelector, st] = best;
  const heading = st.heading / st.n >= 0.6;
  const linkSelector = heading ? "h1 a, h2 a, h3 a, h4 a" : "a";
  return {
    url: pageUrl,
    type: "html",
    category: null,
    label: "Ana sayfa (HTML)",
    intervalMin: 30,
    encoding: "utf-8",
    html: {
      listUrl: pageUrl,
      itemSelector,
      titleSelector: linkSelector,
      linkSelector,
      imageSelector: st.img / st.n >= 0.6 ? "img@src" : null,
      dateSelector: st.time / st.n >= 0.6 ? "time" : null,
      dateFormat: null,
      dateTimeZone: "Europe/Nicosia",
    },
    maxItems: 40,
    maxAgeDays: 14,
    dateTimeZone: "Europe/Nicosia",
    truncateAfter: null,
    ogImageFallback: false,
    enabled: true,
  };
}

function feedFor(url: string, type: FeedConfig["type"], rep?: ValidationReport): FeedConfig {
  const fresh = rep?.newestAgeHours !== null && rep?.newestAgeHours !== undefined && rep.newestAgeHours <= 3;
  return {
    url,
    type,
    category: null,
    label: "Ana akış",
    intervalMin: fresh ? 10 : 30,
    encoding: rep?.charset && rep.charset !== "utf-8" ? rep.charset : "utf-8",
    html: null,
    maxItems: 40,
    maxAgeDays: 14,
    dateTimeZone: "Europe/Nicosia",
    truncateAfter: null,
    ogImageFallback: false,
    enabled: true,
  };
}

/**
 * Owner source intake: homepage -> link rel=alternate, common paths, wp-json, news sitemaps, then an
 * inferred html adapter; every candidate goes through the same validation as the catalog.
 * Returns a SourceConfig proposal (enabled only when validation passed) plus the full report.
 */
export async function autodiscoverFeeds(input: string, o: DiscoverOptions = {}): Promise<IntakeResult> {
  const limiter = o.limiter ?? new HostLimiter({ ratePerSec: 1, burst: 1 });
  const robots =
    o.robots ??
    new RobotsClient({
      ...(o.fetcher ? { fetcher: o.fetcher as typeof safeFetch } : {}),
      ...(o.fetchOptions ? { fetchOptions: o.fetchOptions as SafeFetchOptions } : {}),
    });
  const now = o.now ?? Date.now;
  const result: IntakeResult = { input, homepage: null, proposal: null, tried: [], errors: [] };
  let start: URL;
  try {
    start = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    result.errors.push(`not a URL: ${input}`);
    return result;
  }
  const ctx = {
    source: draftSource(start.hostname, start.origin + "/"),
    now,
    state: {},
    limiter,
    ...(o.fetchOptions ? { fetchOptions: o.fetchOptions } : {}),
    ...(o.fetcher ? { fetcher: o.fetcher } : {}),
  };
  const vopts = { ...o, robots, limiter };
  const max = o.maxCandidates ?? 18;
  const seen = new Set<string>();
  let probes = 0;

  const attempt = async (
    url: string,
    type: FeedConfig["type"],
    source: SourceConfig,
  ): Promise<ValidationReport | null> => {
    if (seen.has(url) || probes >= max) return null;
    seen.add(url);
    probes++;
    const rep = await validateFeedCandidate(feedFor(url, type), source, vopts);
    result.tried.push(rep);
    return rep;
  };

  // 1. homepage (or the pasted URL itself when it is a feed)
  let page: PageInfo | null = null;
  let selfFeed: FeedConfig["type"] | null = null;
  try {
    const out = await fetchBody(
      start.toString(),
      null,
      ctx,
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5",
      false,
    );
    if (!out.notModified) {
      const head = out.text.trimStart().slice(0, 300).toLowerCase();
      if (/^<\?xml|^<rss|^<feed|^<rdf/.test(head))
        selfFeed = head.includes("<feed") && !head.includes("<rss") ? "atom" : "rss";
      else if (/^\s*[{[]/.test(out.text) && /"items"|"_embedded"|"version"/.test(out.text.slice(0, 2000)))
        selfFeed = /"version"/.test(out.text.slice(0, 500)) ? "jsonfeed" : "wp-json";
      else page = parseHomepage(out.text, out.finalUrl);
    }
  } catch (e) {
    result.errors.push(`homepage: ${e instanceof Error ? e.message : String(e)}`);
  }
  const origin = start.origin;
  result.homepage = page?.finalUrl ?? `${origin}/`;
  const lang = page?.lang === "en" || page?.lang === "tr" ? page.lang : "tr";
  const name = page ? (page.siteName ?? cleanSiteName(page.title, start.hostname)) : start.hostname;
  const draft = { ...draftSource(start.hostname, `${origin}/`, lang), name, shortName: name.slice(0, 40) };

  // 2. candidates in tiers
  const valid: Array<{ rep: ValidationReport; type: FeedConfig["type"] }> = [];
  const tryTier = async (list: Array<{ url: string; type: FeedConfig["type"] }>, stopAfterValid = 2) => {
    let hits = 0;
    for (const c of list) {
      const rep = await attempt(c.url, c.type, draft);
      if (rep?.ok) {
        valid.push({ rep, type: c.type });
        if (++hits >= stopAfterValid) break;
      }
    }
  };
  if (selfFeed) await tryTier([{ url: start.toString(), type: selfFeed }]);
  const tier1 = [
    ...(page?.alternates ?? []).map((a) => ({ url: a.href, type: a.type })),
    ...COMMON_FEED_PATHS.map((p) => ({
      url: `${origin}${p}`,
      type: (p.endsWith(".json") ? "jsonfeed" : "rss") as FeedConfig["type"],
    })),
  ];
  if (valid.length === 0) await tryTier(tier1);

  const wpUrl = `${origin}/wp-json/wp/v2/posts?per_page=20&_embed=1`;
  const bestImages = Math.max(0, ...valid.map((v) => v.rep.imageShare));
  if (valid.length === 0 || (page?.wpJson && bestImages < 0.5))
    await tryTier([{ url: wpUrl, type: "wp-json" }], 1);

  if (valid.length === 0) {
    const sm: string[] = [];
    try {
      const pol = await robots.policy(`${origin}/`);
      sm.push(...pol.sitemaps.filter((s) => /news/i.test(s)));
    } catch {
      /* ignore */
    }
    await tryTier(
      [...sm, ...NEWS_SITEMAP_PATHS.map((p) => `${origin}${p}`)].map((u) => ({
        url: u,
        type: "sitemap-news" as const,
      })),
      1,
    );
  }

  const notes: string[] = [];
  let chosen = valid.sort((a, b) => TYPE_RANK[a.type] - TYPE_RANK[b.type] || b.rep.items - a.rep.items)[0];
  // prefer wp-json when it gives images and the plain feed gives none
  const withImg = valid.find((v) => v.rep.imageShare >= 0.5);
  if (chosen && chosen.rep.imageShare < 0.5 && withImg) chosen = withImg;

  // 3. html fallback
  let htmlFeed: FeedConfig | null = null;
  if (!chosen && page) {
    htmlFeed = inferHtmlAdapter(page.html, page.finalUrl);
    if (htmlFeed) {
      const rep = await validateFeedCandidate({ ...htmlFeed }, draft, {
        ...vopts,
        minItems: o.minItems ?? 5,
      });
      result.tried.push(rep);
      // dated and fresh => fully verified; undated lists are proposed but left disabled
      if (rep.items >= (o.minItems ?? 5)) {
        chosen = { rep, type: "html" };
        notes.push(
          "html adapter inferred from repeated link patterns; selectors verified by running them; add a structural-change alarm",
        );
        if (!rep.ok) notes.push("not enabled automatically: freshness/date checks did not pass");
      }
    }
  }
  if (!chosen) {
    result.errors.push("no usable feed, wp-json, news sitemap or html list found");
    return result;
  }

  const feed =
    chosen.type === "html" && htmlFeed ? htmlFeed : feedFor(chosen.rep.feedUrl, chosen.type, chosen.rep);
  const rep = chosen.rep;
  const strategy = rep.imageStrategy ?? (page ? "og:image" : "enclosure");
  if (rep.imageStrategy === null)
    notes.push("no images in the feed: og:image fallback needs images.ogImage=true after review");
  let robotsPolicy: Awaited<ReturnType<RobotsClient["policy"]>> | null = null;
  try {
    robotsPolicy = await robots.policy(feed.html?.listUrl ?? feed.url);
  } catch {
    robotsPolicy = null;
  }
  const today = new Date(now()).toISOString().slice(0, 10);
  const id = slugifyTr(start.hostname.replace(/^www\./, "").split(".")[0] ?? "source") || "source";
  const host = start.hostname;
  const proposalSource = SourceConfigSchema.parse({
    id,
    name,
    shortName: name.slice(0, 40),
    region: guessRegion(host),
    country: guessRegion(host) === "tr" ? "TR" : "KKTC",
    lang: lang === "en" ? "en" : detectLanguage(name, lang) === "en" ? "en" : lang,
    kind: guessKind(host, name),
    homepage: `${origin}/`,
    enabled: rep.ok && (chosen.type !== "html" || (rep.newestAgeHours !== null && rep.ok)),
    weight: 0.5,
    defaultCategory: "gundem",
    feeds: [feed],
    images: { inFeed: rep.imageShare >= 0.5, strategy, proxy: true, ogImage: false, social: false },
    license: {
      reuse: "snippet+link",
      robotsAllowsFeeds: robotsPolicy?.allowed ?? false,
      robotsCheckedAt: today,
      tosReviewed: false,
      contentSignal: {
        aiTrain: robotsPolicy?.aiTrain ?? null,
        search: robotsPolicy?.search ?? null,
        aiInput: robotsPolicy?.aiInput ?? null,
      },
      tdmReservation: rep.checks.find((c) => c.name === "tdm")?.ok === false || !!robotsPolicy?.noai,
      noSnippet: robotsPolicy?.nosnippet ?? false,
      maxSnippet: robotsPolicy?.maxSnippet ?? null,
      crawlDelaySec: robotsPolicy?.crawlDelay ?? null,
      notes: "Auto-discovered via source intake. Terms of use NOT reviewed; review before relying on it.",
    },
    content: { mode: "summary", fetchArticleForAI: false, fullTextLicenseRef: null },
    verified: {
      at: today,
      httpStatus: rep.httpStatus,
      items: rep.items,
      newestItemAt: rep.newestItemAt,
      notes: `intake: ${rep.type}; ${notes.join("; ")}`.trim(),
    },
    origin: "user",
  }) as SourceConfig;
  result.proposal = {
    source: proposalSource,
    report: rep,
    alternatives: result.tried.filter((t) => t !== rep && t.ok),
    notes,
  };
  return result;
}

/** Merge proposals into user.json (same id replaces). Atomic write, previous file kept as .bak. */
export function writeUserSources(
  file: string,
  sources: SourceConfig[],
): { added: string[]; replaced: string[] } {
  let existing: SourceConfig[] = [];
  if (existsSync(file)) {
    try {
      const arr = JSON.parse(readFileSync(file, "utf8")) as unknown;
      if (Array.isArray(arr)) existing = arr as SourceConfig[];
    } catch {
      /* corrupted: keep a copy and start over */
      renameSync(file, `${file}.corrupt-${Date.now()}`);
    }
  }
  const out = [...existing];
  const added: string[] = [];
  const replaced: string[] = [];
  for (const s of sources) {
    const i = out.findIndex((e) => e.id === s.id);
    if (i >= 0) {
      out[i] = s;
      replaced.push(s.id);
    } else {
      out.push(s);
      added.push(s.id);
    }
  }
  if (existsSync(file)) writeFileSync(`${file}.bak`, readFileSync(file));
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(out, null, 2)}\n`);
  renameSync(tmp, file);
  return { added, replaced };
}

/** Plain-text table for the CLI. */
export function formatIntakeTable(results: IntakeResult[]): string {
  const rows = [["input", "id", "type", "items", "newest(h)", "images", "enabled", "checks"]];
  for (const r of results) {
    const p = r.proposal;
    rows.push([
      r.input,
      p?.source.id ?? "-",
      p?.report.type ?? "-",
      String(p?.report.items ?? 0),
      p?.report.newestAgeHours === null || p?.report.newestAgeHours === undefined
        ? "-"
        : String(p.report.newestAgeHours),
      p ? `${Math.round(p.report.imageShare * 100)}%` : "-",
      p ? (p.source.enabled ? "yes" : "no") : "no",
      p
        ? p.report.checks
            .filter((c) => !c.info && !c.ok)
            .map((c) => `${c.name}:FAIL`)
            .join(",") || "ok"
        : (r.errors[0] ?? "no feed"),
    ]);
  }
  const w = rows[0]?.map((_h, i) => Math.max(...rows.map((r) => (r[i] ?? "").length))) ?? [];
  return rows.map((r) => r.map((c, i) => c.padEnd(w[i] ?? 0)).join("  ")).join("\n");
}
