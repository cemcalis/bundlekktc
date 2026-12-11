#!/usr/bin/env node
// SEO linter. Usage: node scripts/seo-lint.mjs --base https://site [--api https://api] [--sample 30] [--json]
// Reads /sitemap.xml (index -> children), samples N pages and checks on-page SEO rules.
// Pure checks (lintPage, checkHreflang, checkSitemapEntries) are exported and unit-tested on fixture HTML.
import { pathToFileURL } from "node:url";

const attr = (tag, name) => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : null;
};
const decode = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((m) => m[0]);
const metaContent = (html, key, by = "name") => {
  for (const t of tags(html, "meta"))
    if ((attr(t, by) ?? "").toLowerCase() === key) return attr(t, "content");
  return null;
};
const REQUIRED = {
  NewsArticle: ["headline", "datePublished", "dateModified", "image", "publisher", "mainEntityOfPage"],
  BreadcrumbList: ["itemListElement"],
  ItemList: ["itemListElement"],
  WebSite: ["name", "url", "potentialAction"],
  Organization: ["name", "url", "logo"],
};

export function parseJsonLd(html) {
  const out = [];
  const errors = [];
  for (const m of html.matchAll(
    /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const j = JSON.parse(m[1]);
      const flat = Array.isArray(j) ? j : j["@graph"] ? j["@graph"] : [j];
      out.push(...flat);
    } catch (e) {
      errors.push(`JSON-LD does not parse: ${e.message}`);
    }
  }
  return { nodes: out, errors };
}

/** Lint one HTML page. `opts.expectIndex` (from the API policy) enables noindex parity. Returns issues. */
export function lintPage(html, pageUrl, opts = {}) {
  const issues = [];
  const add = (level, code, msg) => issues.push({ level, code, msg });
  const titleM = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleM ? decode(titleM[1]).trim() : "";
  if (!title) add("error", "title-missing", "no <title>");
  else if (title.length > 65) add("error", "title-long", `title ${title.length} chars (max 65)`);
  else if (title.length < 15) add("warn", "title-short", `title ${title.length} chars`);
  const descRaw = metaContent(html, "description");
  const desc = descRaw === null ? null : decode(descRaw);
  if (!desc) add("error", "description-missing", "no meta description");
  else if (desc.length > 165 || desc.length < 110)
    add("warn", "description-length", `description ${desc.length} chars (140-160 target)`);
  const h1 = (html.match(/<h1\b/gi) ?? []).length;
  if (h1 !== 1) add("error", "h1-count", `${h1} <h1> elements (exactly 1 expected)`);
  const robots = (metaContent(html, "robots") ?? "").toLowerCase();
  const noindex = /noindex/.test(robots);
  const canon = tags(html, "link")
    .map((t) => ((attr(t, "rel") ?? "").toLowerCase() === "canonical" ? attr(t, "href") : null))
    .filter(Boolean);
  if (canon.length === 0) add("error", "canonical-missing", "no rel=canonical");
  else if (canon.length > 1) add("error", "canonical-multiple", "more than one canonical");
  else {
    let abs = null;
    try {
      abs = new URL(canon[0]);
    } catch {
      add("error", "canonical-relative", `canonical is not absolute: ${canon[0]}`);
    }
    if (abs) {
      const self = new URL(pageUrl);
      const same = abs.origin + abs.pathname === self.origin + self.pathname;
      if (!same && !noindex)
        add("error", "canonical-not-self", `indexable page canonicalises elsewhere: ${canon[0]}`);
      if (abs.search && /utm_|fbclid|gclid/.test(abs.search))
        add("error", "canonical-tracking", "canonical has tracking params");
    }
  }
  if (!noindex && !/max-image-preview:large/.test(robots))
    add("warn", "robots-image-preview", "indexable page lacks max-image-preview:large");
  if (opts.expectIndex === true && noindex)
    add("error", "noindex-parity", "API says indexable, page is noindex");
  if (opts.expectIndex === false && !noindex)
    add("error", "noindex-parity", "API says noindex, page is indexable");
  // JSON-LD
  const { nodes, errors } = parseJsonLd(html);
  for (const e of errors) add("error", "jsonld-parse", e);
  if (nodes.length === 0 && !noindex) add("warn", "jsonld-missing", "no JSON-LD");
  for (const n of nodes) {
    const types = [].concat(n["@type"] ?? []);
    for (const t of types) {
      for (const p of REQUIRED[t] ?? [])
        if (n[p] === undefined || n[p] === null || n[p] === "")
          add("error", "jsonld-required", `${t} missing "${p}"`);
      if (t === "NewsArticle" && typeof n.headline === "string" && n.headline.length > 110)
        add("warn", "jsonld-headline-long", "headline > 110 chars");
      if (t === "BreadcrumbList" && Array.isArray(n.itemListElement))
        n.itemListElement.forEach((it, i) => {
          if (it.position !== i + 1)
            add("error", "breadcrumb-position", `breadcrumb ${i} has position ${it.position}`);
          if (!it.name) add("error", "breadcrumb-name", `breadcrumb ${i} has no name`);
        });
    }
  }
  // images
  for (const t of tags(html, "img")) {
    const src = attr(t, "src") ?? attr(t, "data-src") ?? "?";
    if (attr(t, "alt") === null) add("error", "img-alt", `img without alt: ${src.slice(0, 80)}`);
    if (!attr(t, "width") || !attr(t, "height"))
      add("warn", "img-dimensions", `img without width/height: ${src.slice(0, 80)}`);
  }
  // hreflang + links
  const hreflang = tags(html, "link")
    .filter((t) => (attr(t, "rel") ?? "").toLowerCase() === "alternate" && attr(t, "hreflang"))
    .map((t) => ({ lang: attr(t, "hreflang"), href: attr(t, "href") }));
  const links = [...html.matchAll(/<a\b[^>]*>/gi)].map((m) => attr(m[0], "href")).filter(Boolean);
  const internal = [
    ...new Set(
      links
        .map((h) => {
          try {
            return new URL(decode(h), pageUrl);
          } catch {
            return null;
          }
        })
        .filter((u) => u && u.origin === new URL(pageUrl).origin)
        .map((u) => u.origin + u.pathname + u.search),
    ),
  ];
  return { issues, title, hreflang, internal, noindex, canonical: canon[0] ?? null };
}

/** hreflang reciprocity across fetched pages: pages = Map<url, hreflang[]> */
export function checkHreflang(pages) {
  const issues = [];
  for (const [url, alts] of pages) {
    if (alts.length === 0) continue;
    if (!alts.some((a) => a.href === url))
      issues.push({ level: "error", code: "hreflang-self", msg: `${url} lacks a self-referencing hreflang` });
    for (const a of alts) {
      if (a.href === url || a.lang === "x-default") continue;
      const back = pages.get(a.href);
      if (back && !back.some((b) => b.href === url))
        issues.push({
          level: "error",
          code: "hreflang-reciprocity",
          msg: `${a.href} does not link back to ${url}`,
        });
    }
  }
  return issues;
}

/** Sitemap protocol + parity checks on parsed entries [{loc,lastmod}] */
export function checkSitemapEntries(entries, { limit = 50000, noindexUrls = new Set() } = {}) {
  const issues = [];
  if (entries.length > limit)
    issues.push({ level: "error", code: "sitemap-limit", msg: `${entries.length} URLs (max ${limit})` });
  const seen = new Set();
  for (const e of entries) {
    if (!/^https?:\/\//.test(e.loc))
      issues.push({ level: "error", code: "sitemap-relative", msg: `not absolute: ${e.loc}` });
    if (seen.has(e.loc))
      issues.push({ level: "error", code: "sitemap-duplicate", msg: `duplicate: ${e.loc}` });
    seen.add(e.loc);
    if (e.lastmod && Number.isNaN(Date.parse(e.lastmod)))
      issues.push({ level: "error", code: "sitemap-lastmod", msg: `bad lastmod on ${e.loc}` });
    if (noindexUrls.has(e.loc))
      issues.push({
        level: "error",
        code: "sitemap-noindex",
        msg: `noindex page listed in sitemap: ${e.loc}`,
      });
  }
  return issues;
}

export const parseSitemapXml = (xml) => ({
  isIndex: /<sitemapindex\b/i.test(xml),
  entries: [...xml.matchAll(/<(?:url|sitemap)>([\s\S]*?)<\/(?:url|sitemap)>/gi)].map((m) => ({
    loc: decode((/<loc>([\s\S]*?)<\/loc>/i.exec(m[1]) ?? [])[1] ?? "").trim(),
    lastmod: ((/<lastmod>([\s\S]*?)<\/lastmod>/i.exec(m[1]) ?? [])[1] ?? "").trim(),
  })),
});

async function get(url, ms = 15000) {
  const hops = [];
  let cur = url;
  for (let i = 0; i < 6; i++) {
    const res = await fetch(cur, {
      redirect: "manual",
      signal: AbortSignal.timeout(ms),
      headers: { "user-agent": "ada-seo-lint/1" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      hops.push(cur);
      cur = new URL(res.headers.get("location"), cur).href;
      continue;
    }
    return { status: res.status, body: await res.text(), final: cur, hops };
  }
  return { status: 0, body: "", final: cur, hops };
}

export async function run(argv) {
  const arg = (k, d) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 ? argv[i + 1] : d;
  };
  const base = (arg("base") ?? "").replace(/\/$/, "");
  if (!base) {
    console.error("usage: seo-lint.mjs --base <url> [--api <url>] [--sample 30] [--json]");
    return 2;
  }
  const api = (arg("api") ?? "").replace(/\/$/, "");
  const sample = Number(arg("sample", "30"));
  const issues = [];
  const push = (url, list) => {
    for (const i of list) issues.push({ url, ...i });
  };
  let sm = await get(`${base}/sitemaps/index.xml`);
  if (sm.status !== 200) sm = await get(`${base}/sitemap.xml`);
  if (sm.status !== 200) {
    console.error(`sitemap index (/sitemaps/index.xml, /sitemap.xml) -> ${sm.status}`);
    return 1;
  }
  const parsed = parseSitemapXml(sm.body);
  const urls = [];
  if (parsed.isIndex) {
    for (const child of parsed.entries.slice(0, 40)) {
      const r = await get(child.loc);
      if (r.status !== 200)
        push(child.loc, [{ level: "error", code: "sitemap-fetch", msg: `status ${r.status}` }]);
      else {
        const p = parseSitemapXml(r.body);
        push(child.loc, checkSitemapEntries(p.entries));
        urls.push(...p.entries.filter((e) => !/\.(png|jpe?g|webp)(\?|$)/i.test(e.loc)).map((e) => e.loc));
      }
    }
  } else {
    push(sm.final, checkSitemapEntries(parsed.entries));
    urls.push(...parsed.entries.map((e) => e.loc));
  }
  const pick =
    urls.length <= sample
      ? urls
      : Array.from({ length: sample }, (_, i) => urls[Math.floor((i * urls.length) / sample)]);
  const hreflangPages = new Map();
  const internalChecked = new Map();
  for (const u of pick) {
    const r = await get(u);
    if (r.hops.length > 1)
      push(u, [{ level: "error", code: "redirect-chain", msg: `${r.hops.length} hops` }]);
    if (r.status !== 200) {
      push(u, [{ level: "error", code: "sitemap-status", msg: `sitemap URL answers ${r.status}` }]);
      continue;
    }
    let expectIndex;
    const m = /([0-9a-z]{8})$/.exec(new URL(u).pathname);
    if (api && m) {
      const kind =
        new URL(u).pathname.startsWith("/haber") || new URL(u).pathname.startsWith("/story")
          ? "story"
          : "article";
      const c = await get(`${api}/v1/seo/check/${kind}/${m[1]}`).catch(() => null);
      if (c?.status === 200) expectIndex = JSON.parse(c.body).indexable;
    }
    const res = lintPage(r.body, u, { expectIndex });
    push(u, res.issues);
    hreflangPages.set(u, res.hreflang);
    for (const l of res.internal.slice(0, 8)) {
      if (internalChecked.has(l)) continue;
      const lr = await get(l).catch(() => ({ status: 0, hops: [] }));
      internalChecked.set(l, lr.status);
      if (lr.status >= 400 || lr.status === 0)
        push(u, [{ level: "error", code: "broken-link", msg: `${l} -> ${lr.status}` }]);
      else if (lr.hops.length > 1)
        push(u, [{ level: "warn", code: "redirect-chain", msg: `${l} ${lr.hops.length} hops` }]);
    }
  }
  push(base, checkHreflang(hreflangPages));
  const errors = issues.filter((i) => i.level === "error").length;
  if (argv.includes("--json")) console.log(JSON.stringify({ checked: pick.length, errors, issues }, null, 2));
  else {
    for (const i of issues)
      console.log(`${i.level.toUpperCase().padEnd(5)} ${i.code.padEnd(22)} ${i.msg}  [${i.url}]`);
    console.log(`\n${pick.length} pages sampled, ${errors} errors, ${issues.length - errors} warnings`);
  }
  return errors ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  run(process.argv.slice(2)).then((c) => process.exit(c));
