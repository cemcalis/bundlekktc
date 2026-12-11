#!/usr/bin/env node
// Ada content-pipeline research prototype (2026-11-25).
// Measures: feed excerpt/full-text/image availability, article-page extractability across
// extraction stacks, charset handling, speed, memory; implements the fetch-compliance
// primitives Ada's `content` module must have (SSRF-safe GET, robots.txt, X-Robots-Tag /
// meta directives, TDM, paywall heuristics, per-host rate limit).
//
// Usage (all stages cache to --work, default ./work):
//   node extract.mjs sample  [--per-feed 5]            # fetch feeds, keep N newest items each
//   node extract.mjs pages                              # robots-check + fetch the article pages
//   node extract.mjs run     [--out sample-output.json] # run every extractor, write the report
//   node extract.mjs bench <extractor>                  # one extractor only (use /usr/bin/time -l)
//   node extract.mjs all                                # sample + pages + run
// Nothing here is production code. Article text is never written to the report: only
// lengths, hashes and booleans (retention rule: derived data only).

import net from 'node:net';
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { XMLParser } from 'fast-xml-parser';
import { parseHTML } from 'linkedom';

export const UA = 'AdaBot/0.1 (research)';
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- feed manifest
// Catalog ids match apps/api/data/sources/*.json where they exist.
export const OUTLETS = [
  { id: 'yeniduzen', region: 'kktc', lang: 'tr', feed: 'https://www.yeniduzen.com/rss/', type: 'rss' },
  { id: 'kibris-gazetesi', region: 'kktc', lang: 'tr', feed: 'https://kibrisgazetesi.com/wp-json/wp/v2/posts?per_page=8&_embed=1', type: 'wp-json' },
  { id: 'ozgur-gazete-kibris', region: 'kktc', lang: 'tr', feed: 'https://ozgurgazetekibris.com/wp-json/wp/v2/posts?per_page=8&_embed=1', type: 'wp-json' },
  { id: 'detay-kibris', region: 'kktc', lang: 'tr', feed: 'https://www.detaykibris.com/rss/', type: 'rss' },
  { id: 'gundem-kibris', region: 'kktc', lang: 'tr', feed: 'https://www.gundemkibris.com/rss', type: 'rss' },
  { id: 'kibris-genc-tv', region: 'kktc', lang: 'tr', feed: 'https://www.kibrisgenctv.com/rss', type: 'rss' },
  { id: 'haberkibris', region: 'kktc', lang: 'tr', feed: 'https://haberkibris.com/rss.php', type: 'rss' },
  { id: 'kibris-manset', region: 'kktc', lang: 'tr', feed: 'https://www.kibrismanset.com/rss', type: 'rss' },
  { id: 'cyprus-mail', region: 'world', lang: 'en', feed: 'https://cyprus-mail.com/feed/', type: 'rss' },
  { id: 'cyprus-today', region: 'kktc', lang: 'en', feed: 'https://cyprustodayonline.com/rss/category/news', type: 'rss' },
  { id: 'bbc-turkce', region: 'tr', lang: 'tr', feed: 'https://feeds.bbci.co.uk/turkce/rss.xml', type: 'rss' },
  { id: 'trt-haber', region: 'tr', lang: 'tr', feed: 'https://www.trthaber.com/sondakika.rss', type: 'rss' },
  { id: 'anadolu-ajansi', region: 'tr', lang: 'tr', feed: 'https://www.aa.com.tr/tr/rss/default?cat=guncel', type: 'rss' },
  { id: 'hurriyet', region: 'tr', lang: 'tr', feed: 'https://www.hurriyet.com.tr/rss/gundem', type: 'rss' },
  { id: 'sozcu', region: 'tr', lang: 'tr', feed: 'https://www.sozcu.com.tr/feeds-rss-category-gundem', type: 'rss' },
  { id: 'cumhuriyet', region: 'tr', lang: 'tr', feed: 'https://www.cumhuriyet.com.tr/rss', type: 'rss' },
  // Probed and excluded (kept for the record): brtk.net/feed answers 403 + Cloudflare challenge;
  // kibrispostasi.com has no feed (HTML adapter only); rss.dw.com/xml/rss-tr-all -> "no feed by that name".
];

// ---------------------------------------------------------------- SSRF-safe GET
const BLOCKED = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) BLOCKED.addSubnet(a, p, 'ipv4');
for (const [a, p] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['2001:db8::', 32], ['64:ff9b::', 96]]) BLOCKED.addSubnet(a, p, 'ipv6');

export function isBlockedIp(addr) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(addr);
  if (mapped) addr = mapped[1];
  const fam = net.isIPv4(addr) ? 'ipv4' : net.isIPv6(addr) ? 'ipv6' : null;
  return fam === null || BLOCKED.check(addr, fam);
}

function guardedLookup(hostname, opts, cb) {
  // Validate at connect time so a DNS-rebinding answer cannot slip a private IP past a pre-check.
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some((a) => isBlockedIp(a.address))) return cb(Object.assign(new Error('SSRF_BLOCKED ' + hostname), { code: 'SSRF_BLOCKED' }));
    if (opts && opts.all) return cb(null, addrs);
    return cb(null, addrs[0].address, addrs[0].family);
  });
}

export function assertFetchable(u) {
  const url = new URL(u);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('SSRF_BLOCKED scheme');
  if (url.username || url.password) throw new Error('SSRF_BLOCKED credentials');
  if (url.port && !['80', '443'].includes(url.port)) throw new Error('SSRF_BLOCKED port');
  const h = url.hostname.replace(/^\[|\]$/g, '');
  if ((net.isIP(h) && isBlockedIp(h)) || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal')) throw new Error('SSRF_BLOCKED host');
  return url;
}

const lastHit = new Map(); // host -> ts
export async function politeWait(host, minMs = 1000) {
  const now = Date.now();
  const wait = Math.max(0, (lastHit.get(host) ?? 0) + minMs - now);
  lastHit.set(host, now + wait);
  if (wait) await new Promise((r) => setTimeout(r, wait));
}

export async function safeGet(u, { ua = UA, maxBytes = 3_000_000, timeoutMs = 20_000, maxRedirects = 3, accept = '*/*', headers = {}, minGapMs = 1000 } = {}) {
  let current = u;
  const chain = [];
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const url = assertFetchable(current);
    await politeWait(url.host, minGapMs);
    const t0 = performance.now();
    const res = await new Promise((resolve, reject) => {
      const lib = url.protocol === 'https:' ? https : http;
      const req = lib.request(url, { method: 'GET', lookup: guardedLookup, timeout: timeoutMs, headers: { 'user-agent': ua, accept, 'accept-encoding': 'gzip, br', ...headers } }, (r) => {
        const enc = (r.headers['content-encoding'] || '').toLowerCase();
        let stream = r;
        if (enc === 'gzip') stream = r.pipe(zlib.createGunzip());
        else if (enc === 'br') stream = r.pipe(zlib.createBrotliDecompress());
        else if (enc === 'deflate') stream = r.pipe(zlib.createInflate());
        const chunks = [];
        let size = 0;
        let truncated = false;
        stream.on('data', (c) => { size += c.length; if (size > maxBytes) { truncated = true; req.destroy(); } else chunks.push(c); });
        stream.on('end', () => resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks), truncated }));
        stream.on('error', reject);
        r.on('close', () => { if (truncated) resolve({ status: r.statusCode, headers: r.headers, body: Buffer.concat(chunks), truncated }); });
      });
      req.on('timeout', () => req.destroy(Object.assign(new Error('TIMEOUT'), { code: 'TIMEOUT' })));
      req.on('error', (e) => (e.code === 'ECONNRESET' ? resolve({ status: 0, headers: {}, body: Buffer.alloc(0), truncated: true }) : reject(e)));
      req.end();
    });
    chain.push({ url: current, status: res.status });
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
      current = new URL(res.headers.location, url).href;
      continue;
    }
    return { ...res, finalUrl: current, ms: Math.round(performance.now() - t0), chain };
  }
  throw new Error('TOO_MANY_REDIRECTS');
}

// ---------------------------------------------------------------- charset
// WHATWG: iso-8859-9 and windows-1254 share one decoder, so label both as windows-1254.
export function decodeBody(buf, headers = {}) {
  const ct = String(headers['content-type'] || '');
  let label = /charset\s*=\s*["']?([\w-]+)/i.exec(ct)?.[1]?.toLowerCase();
  let source = label ? 'header' : null;
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) { label = 'utf-8'; source = 'bom'; }
  if (!label) {
    const head = buf.subarray(0, 4096).toString('latin1');
    const m = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head) || /<meta[^>]+content=["'][^"']*charset=([\w-]+)/i.exec(head) || /<\?xml[^>]+encoding=["']([\w-]+)/i.exec(head);
    if (m) { label = m[1].toLowerCase(); source = 'meta'; }
  }
  if (label === 'iso-8859-9' || label === 'latin5' || label === 'windows-1254') label = 'windows-1254';
  let text;
  let finalLabel = label || 'utf-8';
  try { text = new TextDecoder(finalLabel, { fatal: finalLabel === 'utf-8' }).decode(buf); }
  catch {
    // declared utf-8 but invalid bytes -> a legacy Turkish page lying about itself
    finalLabel = 'windows-1254';
    source = (source || 'default') + '+fallback';
    text = new TextDecoder('windows-1254').decode(buf);
  }
  return { text, charset: finalLabel, source: source || 'default' };
}

const MOJIBAKE = /Ã[\u0080-¿]|Ä[±°\u009F\u009E]|Å[\u009F\u009E]|�/g;
export function mojibakeCount(s) { return (s.match(MOJIBAKE) || []).length; }

// ---------------------------------------------------------------- robots.txt (RFC 9309)
export function parseRobots(text) {
  const groups = [];
  let cur = null;
  let lastWasAgent = false;
  for (const raw of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const k = m[1].toLowerCase();
    const v = m[2].trim();
    if (k === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [], crawlDelay: null }; groups.push(cur); }
      cur.agents.push(v.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!cur) continue;
    if (k === 'allow' || k === 'disallow') { if (v !== '' || k === 'allow') cur.rules.push({ allow: k === 'allow', pattern: v }); }
    else if (k === 'crawl-delay') cur.crawlDelay = Number(v) || null;
  }
  return { groups };
}

function ruleRegex(p) {
  const anchored = p.endsWith('$');
  const body = (anchored ? p.slice(0, -1) : p).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp('^' + body + (anchored ? '$' : ''));
}

export function robotsDecision(parsed, pathAndQuery, token = 'adabot') {
  const pick = (names) => parsed.groups.filter((g) => g.agents.some((a) => names.includes(a)));
  let groups = pick([token]);
  if (!groups.length) groups = pick(['*']);
  if (!groups.length) return { allowed: true, matched: null, group: null, crawlDelay: null };
  const rules = groups.flatMap((g) => g.rules);
  let best = null;
  for (const r of rules) {
    if (r.pattern === '') continue;
    if (!ruleRegex(r.pattern).test(pathAndQuery)) continue;
    if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow && !best.allow)) best = r;
  }
  return { allowed: best ? best.allow : true, matched: best, group: groups[0].agents.join(','), crawlDelay: groups.find((g) => g.crawlDelay)?.crawlDelay ?? null };
}

const robotsCache = new Map();
export async function robotsFor(origin) {
  const hit = robotsCache.get(origin);
  if (hit && Date.now() - hit.at < 24 * 3600_000) return hit;
  let entry;
  try {
    const r = await safeGet(origin + '/robots.txt', { maxBytes: 512_000, accept: 'text/plain' });
    const isHtml = /text\/html/i.test(r.headers['content-type'] || '') && /<html|<!doctype/i.test(r.body.subarray(0, 300).toString('latin1'));
    if (r.status >= 200 && r.status < 300 && !isHtml) entry = { status: r.status, kind: 'parsed', parsed: parseRobots(decodeBody(r.body, r.headers).text) };
    else if (r.status === 404 || r.status === 410 || (r.status >= 200 && r.status < 300 && isHtml)) entry = { status: r.status, kind: 'absent', parsed: { groups: [] } }; // RFC 9309: 4xx = no restrictions
    else if (r.status === 401 || r.status === 403) entry = { status: r.status, kind: 'wall', parsed: { groups: [{ agents: ['*'], rules: [{ allow: false, pattern: '/' }], crawlDelay: null }] } }; // Ada policy: stricter than RFC, a 401/403 on robots.txt is a bot wall
    else entry = { status: r.status, kind: 'error', parsed: { groups: [{ agents: ['*'], rules: [{ allow: false, pattern: '/' }], crawlDelay: null }] } }; // 5xx: RFC says assume disallow-all
  } catch (e) {
    entry = { status: 0, kind: 'error', error: String(e.code || e.message), parsed: { groups: [{ agents: ['*'], rules: [{ allow: false, pattern: '/' }], crawlDelay: null }] } };
  }
  entry.at = Date.now();
  robotsCache.set(origin, entry);
  return entry;
}

// ---------------------------------------------------------------- opt-out directives
export function parseDirectives(headers, document) {
  const toks = new Set();
  const maxSnippets = [];
  const absorb = (s) => {
    for (let part of String(s || '').toLowerCase().split(',')) {
      part = part.trim();
      // "adabot: noai" scoped form of X-Robots-Tag; unscoped or scoped to us/*
      const scoped = /^([a-z0-9_-]+)\s*:\s*(.*)$/.exec(part);
      if (scoped && !/^max-/.test(part) && !/^unavailable_after/.test(part)) { if (!['adabot', '*'].includes(scoped[1])) continue; part = scoped[2].trim(); }
      const ms = /^max-snippet\s*:\s*(-?\d+)/.exec(part);
      if (ms) { maxSnippets.push(Number(ms[1])); continue; }
      if (part) toks.add(part);
    }
  };
  const xr = headers['x-robots-tag'];
  if (xr) absorb(Array.isArray(xr) ? xr.join(',') : xr);
  if (document) for (const el of document.querySelectorAll('meta[name]')) {
    const n = (el.getAttribute('name') || '').toLowerCase();
    if (n === 'robots' || n === 'adabot') absorb(el.getAttribute('content'));
  }
  const tdm = String(headers['tdm-reservation'] || '').trim() === '1';
  const none = toks.has('none');
  return {
    noai: toks.has('noai'),
    noimageai: toks.has('noimageai') || toks.has('noimageindex'),
    noarchive: toks.has('noarchive') || toks.has('nocache'),
    nosnippet: toks.has('nosnippet') || none,
    noindex: toks.has('noindex') || none,
    maxSnippet: maxSnippets.length ? Math.min(...maxSnippets) : null,
    tdmReservation: tdm,
    raw: [...toks],
  };
}

export async function tdmrepFor(origin) {
  try {
    const r = await safeGet(origin + '/.well-known/tdmrep.json', { maxBytes: 64_000, accept: 'application/json' });
    if (r.status !== 200) return { present: false };
    const j = JSON.parse(decodeBody(r.body, r.headers).text);
    // Soft-404 guard: several CMSs answer 200 + {"error":true,...} JSON for unknown paths. The TDMRep file is an ARRAY of {location, tdm-reservation}.
    const valid = Array.isArray(j) && j.length > 0 && j.every((x) => x && typeof x === 'object' && 'location' in x && 'tdm-reservation' in x);
    if (!valid) return { present: false, softNotFound: !Array.isArray(j) };
    return { present: true, rules: j, any1: j.some((x) => Number(x['tdm-reservation']) === 1) };
  } catch { return { present: false }; }
}

// ---------------------------------------------------------------- paywall / access heuristics
const PAYWALL_TEXT = /(abone\s+ol|üye\s+ol(?:arak)?\s+(?:oku|devam)|devamını\s+okumak\s+için\s+(?:giriş|abone|üye)|premium\s+içerik|subscribe\s+to\s+(?:read|continue)|for\s+subscribers\s+only|this\s+article\s+is\s+for\s+subscribers)/i;
export function detectPaywall(document, jsonld, bodyChars) {
  const signals = [];
  if (jsonld.some((a) => a.isAccessibleForFree === false || String(a.isAccessibleForFree).toLowerCase() === 'false')) signals.push('jsonld:isAccessibleForFree=false');
  if (document.querySelector('[class*="paywall" i],[id*="paywall" i],[class*="premium-wall" i],[data-paywall]')) signals.push('dom:paywall-class');
  const txt = (document.body?.textContent || '').slice(0, 200_000);
  const m = PAYWALL_TEXT.exec(txt);
  if (m && bodyChars < 1200) signals.push('text:' + m[0].toLowerCase().slice(0, 30));
  return { paywalled: signals.length > 0, signals };
}

// ---------------------------------------------------------------- helpers
const norm = (s) => String(s || '').replace(/ /g, ' ').replace(/[ \t\r\f\v]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
export function foldTr(s) {
  return String(s || '').toLocaleLowerCase('tr-TR').replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/İ/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
export function htmlToText(html) {
  if (!html) return '';
  const { document } = parseHTML(`<!doctype html><html><body><div>${html}</div></body></html>`);
  for (const el of document.querySelectorAll('script,style,noscript')) el.remove();
  for (const el of document.querySelectorAll('p,br,li,h1,h2,h3,h4,div')) el.after('\n');
  return norm(document.body.textContent);
}
const asArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const txt = (x) => (x == null ? '' : typeof x === 'object' ? String(x['#text'] ?? x['__cdata'] ?? '') : String(x));

// ---------------------------------------------------------------- feed parsing
export function parseFeed(bodyText, type) {
  if (type === 'wp-json') {
    return JSON.parse(bodyText).map((p) => {
      const media = p._embedded?.['wp:featuredmedia']?.[0];
      return {
        title: htmlToText(p.title?.rendered), link: p.link, published: p.date_gmt ? p.date_gmt + 'Z' : p.date,
        descriptionRaw: p.excerpt?.rendered || '', contentRaw: p.content?.rendered || '',
        image: media?.source_url ? { url: media.source_url, via: 'wp-embed' } : null,
        author: p._embedded?.author?.[0]?.name || null,
      };
    });
  }
  const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', cdataPropName: '__cdata', textNodeName: '#text', processEntities: true, trimValues: true });
  const doc = xml.parse(bodyText.replace(/^﻿/, ''));
  const channel = doc.rss?.channel ?? doc['rdf:RDF'] ?? doc.feed;
  let items = asArray(channel?.item ?? channel?.entry);
  return items.map((it) => {
    const enc = asArray(it.enclosure).find((e) => /^image\//.test(e['@_type'] || '') || /\.(jpe?g|png|webp)(\?|$)/i.test(e['@_url'] || ''));
    const mc = asArray(it['media:content']).find((m) => m['@_url'] && (!m['@_medium'] || m['@_medium'] === 'image' || /image/.test(m['@_type'] || '')));
    const mt = asArray(it['media:thumbnail']).find((m) => m['@_url']);
    const desc = txt(it.description) || txt(it.summary);
    const content = txt(it['content:encoded']) || txt(it.content);
    const imgInHtml = /<img[^>]+src=["']([^"']+)/i.exec(content || desc);
    const image = enc ? { url: enc['@_url'], via: 'enclosure' } : mc ? { url: mc['@_url'], via: 'media:content' } : mt ? { url: mt['@_url'], via: 'media:thumbnail' } : imgInHtml ? { url: imgInHtml[1], via: 'content-html' } : it.image ? { url: txt(it.image), via: 'image-tag' } : it.imageUrl ? { url: txt(it.imageUrl), via: 'imageUrl-tag' } : null;
    const link = typeof it.link === 'object' ? it.link['@_href'] : txt(it.link) || txt(it.guid);
    return {
      title: htmlToText(txt(it.title)), link: link?.trim(), published: txt(it.pubDate) || txt(it.published) || txt(it['dc:date']) || txt(it.updated),
      descriptionRaw: desc, contentRaw: content, image, author: txt(it['dc:creator']) || txt(it.author) || null,
    };
  });
}

export function feedItemStats(item) {
  const desc = htmlToText(item.descriptionRaw);
  const content = htmlToText(item.contentRaw);
  return { excerptChars: desc.length, contentEncodedChars: content.length, hasImage: !!item.image, imageVia: item.image?.via ?? null };
}

// ---------------------------------------------------------------- extractors
function jsonLdArticles(document) {
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const t = asArray(n['@type']).join(',');
    if (/(NewsArticle|Article|ReportageNewsArticle|BlogPosting|LiveBlogPosting)/.test(t)) {
      const author = asArray(n.author).map((a) => (typeof a === 'string' ? a : a?.name)).filter(Boolean).join(', ');
      out.push({ type: t, headline: n.headline, author, datePublished: n.datePublished, dateModified: n.dateModified, articleBody: typeof n.articleBody === 'string' ? n.articleBody : '', description: n.description, isAccessibleForFree: n.isAccessibleForFree, image: typeof n.image === 'string' ? n.image : asArray(n.image)[0]?.url ?? asArray(n.image)[0] ?? null });
    }
    if (n['@graph']) walk(n['@graph']);
  };
  for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
    const raw = (s.textContent || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    try { walk(JSON.parse(raw)); } catch { /* malformed JSON-LD is common; skip */ }
  }
  return out;
}

const meta = (document, sel) => document.querySelector(sel)?.getAttribute('content') || null;
function metaBundle(document) {
  return {
    title: meta(document, 'meta[property="og:title"]') || document.querySelector('title')?.textContent || null,
    description: meta(document, 'meta[property="og:description"]') || meta(document, 'meta[name="description"]'),
    image: meta(document, 'meta[property="og:image"]') || meta(document, 'meta[name="twitter:image"]'),
    published: meta(document, 'meta[property="article:published_time"]') || meta(document, 'meta[name="date"]'),
    author: meta(document, 'meta[name="author"]') || meta(document, 'meta[property="article:author"]'),
    amp: document.querySelector('link[rel="amphtml"]')?.getAttribute('href') || null,
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || null,
    lang: document.documentElement?.getAttribute('lang') || null,
  };
}

const lead = (text) => (text.split('\n').find((p) => p.trim().length >= 40) || '').trim();

export const EXTRACTORS = {
  async 'readability+linkedom'({ html, url }) {
    const { Readability } = await import('@mozilla/readability');
    const { document } = parseHTML(html);
    const a = new Readability(document, { charThreshold: 200, keepClasses: false }).parse();
    if (!a) return null;
    return { title: a.title, author: a.byline, date: a.publishedTime, text: norm(a.textContent), siteName: a.siteName };
  },
  async 'readability+jsdom'({ html, url }) {
    const { Readability } = await import('@mozilla/readability');
    const { JSDOM, VirtualConsole } = await import('jsdom');
    const dom = new JSDOM(html, { url, virtualConsole: new VirtualConsole() }); // no scripts executed (default runScripts off)
    const a = new Readability(dom.window.document, { charThreshold: 200, keepClasses: false }).parse();
    dom.window.close();
    if (!a) return null;
    return { title: a.title, author: a.byline, date: a.publishedTime, text: norm(a.textContent), siteName: a.siteName };
  },
  async defuddle({ html, url }) {
    const { Defuddle } = await import('defuddle/node');
    const { document } = parseHTML(html);
    const r = await Defuddle(document, url, {});
    if (!r) return null;
    return { title: r.title, author: r.author, date: r.published, text: htmlToText(r.content), siteName: r.site };
  },
  async 'article-extractor'({ html, url }) {
    const { extractFromHtml } = await import('@extractus/article-extractor');
    const r = await extractFromHtml(html, url, { contentLengthThreshold: 200 });
    if (!r) return null;
    return { title: r.title, author: r.author, date: r.published, text: htmlToText(r.content), siteName: r.source };
  },
  async 'jsonld-articleBody'({ html }) {
    const { document } = parseHTML(html);
    const a = jsonLdArticles(document).find((x) => x.articleBody && x.articleBody.length > 50) || jsonLdArticles(document)[0];
    if (!a) return null;
    return { title: a.headline, author: a.author, date: a.datePublished, text: htmlToText(a.articleBody), siteName: null };
  },
  async 'og-meta-only'({ html }) {
    const { document } = parseHTML(html);
    const m = metaBundle(document);
    if (!m.description) return null;
    return { title: m.title, author: m.author, date: m.published, text: norm(m.description), siteName: null };
  },
};

// quality proxies (no ground truth available: see report for how they are used)
const NOISE = /(yorum\s+yap|yorumlar|paylaş|facebook'ta|whatsapp|twitter'da|ilgili\s+haberler|abone\s+ol|bültene|tüm\s+hakları|çerez|cookie|reklam|google\s+haber|etiketler?\s*:|okunma|read\s+more|related\s+articles?|share\s+this|subscribe)/i;
export function assess(res, ctx) {
  if (!res) return { ok: false, bodyChars: 0 };
  const text = res.text || '';
  const paras = text.split('\n').filter((p) => p.trim());
  const foldedBody = foldTr(text);
  const exWords = foldTr(ctx.feedExcerpt).split(' ').filter(Boolean).slice(0, 8).join(' ');
  const titleWords = foldTr(ctx.feedTitle).split(' ').filter(Boolean);
  const bodyWords = new Set(foldedBody.split(' '));
  const noisy = paras.filter((p) => NOISE.test(p) && p.length < 140).length;
  const trChars = (text.match(/[ğşıİçöüĞŞÇÖÜ]/g) || []).length;
  return {
    ok: text.length >= 300,
    bodyChars: text.length,
    paragraphs: paras.length,
    hasTitle: !!res.title,
    titleMatchesFeed: titleWords.length ? titleWords.filter((w) => bodyWords.has(w) || foldTr(res.title).includes(w)).length / titleWords.length >= 0.6 : null,
    hasAuthor: !!res.author,
    hasDate: !!res.date,
    leadChars: lead(text).length,
    excerptHit: exWords.length >= 12 ? foldedBody.includes(exWords) : null, // feed excerpt's first 8 words found in the body
    noiseParagraphs: noisy,
    noiseRatio: paras.length ? +(noisy / paras.length).toFixed(2) : 0,
    mojibake: mojibakeCount(text),
    turkishCharShare: text.length ? +(trChars / text.length).toFixed(3) : 0,
    textSha: sha(text),
  };
}


// ---------------------------------------------------------------- gold standard (proxy ground truth)
// Hand-verified body selectors (paragraphs only) for outlets whose JSON-LD has no articleBody, plus the wp-json
// "content.rendered" (the CMS's own body) and JSON-LD articleBody. Used ONLY to score extractors, never shipped.
export const GOLD_SELECTORS = {
  'yeniduzen': '.text-content p', 'detay-kibris': '#news_content p', 'haberkibris': '#detay p', 'cyprus-today': '.blog-details p',
  'trt-haber': '.news-content-container p', 'anadolu-ajansi': '.prose p', 'bbc-turkce': 'main p.e17x9cvu0',
  'kibris-gazetesi': '.kanews-article-content p', 'ozgur-gazete-kibris': '#the-post .entry-content p',
};
export function goldText(m, document, jl, feedItem) {
  const sel = GOLD_SELECTORS[m.outlet];
  if (sel) {
    const t = norm([...document.querySelectorAll(sel)].map((p) => p.textContent.trim()).filter(Boolean).join('\n'));
    if (t.length >= 200) return { source: 'selector', text: t };
  }
  const wp = feedItem && htmlToText(feedItem.contentRaw);
  if (wp && wp.length >= 200) return { source: 'wp-json-content', text: wp };
  const a = jl.find((x) => x.articleBody && x.articleBody.length >= 300);
  if (a) return { source: 'jsonld', text: htmlToText(a.articleBody) };
  return null;
}
const shingles = (s, n = 4) => { const w = foldTr(s).split(' ').filter(Boolean); const out = new Set(); for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(' ')); return out; };
export function goldScore(extracted, gold) {
  const G = shingles(gold); const E = shingles(extracted);
  if (!G.size) return null;
  let hit = 0; for (const g of G) if (E.has(g)) hit++;
  let eh = 0; for (const e of E) if (G.has(e)) eh++;
  const recall = hit / G.size; const precision = E.size ? eh / E.size : 0;
  return { recall: +recall.toFixed(3), precision: +precision.toFixed(3), f1: recall + precision ? +(2 * recall * precision / (recall + precision)).toFixed(3) : 0 };
}

// ---------------------------------------------------------------- stages
function cli() {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
  return { cmd, args, opt, work: path.resolve(opt('work', path.join(HERE, 'work'))) };
}

async function stageSample({ work, opt }) {
  fs.mkdirSync(path.join(work, 'feeds'), { recursive: true });
  const per = Number(opt('per-feed', 5));
  const out = [];
  for (const o of OUTLETS) {
    const rec = { ...o, fetchedAt: new Date().toISOString() };
    try {
      const origin = new URL(o.feed).origin;
      const rb = await robotsFor(origin);
      const d = robotsDecision(rb.parsed, new URL(o.feed).pathname + new URL(o.feed).search);
      rec.robots = { kind: rb.kind, status: rb.status, feedAllowed: d.allowed, crawlDelay: d.crawlDelay };
      const r = await safeGet(o.feed, { accept: 'application/rss+xml, application/xml, application/json, */*' });
      rec.http = { status: r.status, bytes: r.body.length, contentType: r.headers['content-type'] || null, ms: r.ms };
      const dec = decodeBody(r.body, r.headers);
      rec.charset = { label: dec.charset, source: dec.source, mojibake: mojibakeCount(dec.text) };
      const items = parseFeed(dec.text, o.type).filter((i) => i.link && i.title);
      rec.itemsInFeed = items.length;
      rec.items = items.slice(0, per).map((i) => ({ ...i, stats: feedItemStats(i) }));
      rec.feedHasContentEncoded = items.slice(0, per).some((i) => htmlToText(i.contentRaw).length > 0);
    } catch (e) { rec.error = String(e.code || e.message); rec.items = []; }
    console.error(`sample ${o.id}: ${rec.http?.status ?? rec.error} items=${rec.itemsInFeed ?? 0}`);
    out.push(rec);
  }
  fs.writeFileSync(path.join(work, 'feeds-sample.json'), JSON.stringify(out, null, 1));
}

async function stagePages({ work }) {
  const sample = JSON.parse(fs.readFileSync(path.join(work, 'feeds-sample.json'), 'utf8'));
  fs.mkdirSync(path.join(work, 'pages'), { recursive: true });
  const manifest = [];
  for (const o of sample) {
    for (const [idx, it] of o.items.entries()) {
      const id = `${o.id}-${idx}`;
      const rec = { id, outlet: o.id, link: it.link, feedTitle: it.title, feedExcerpt: htmlToText(it.descriptionRaw), feedContentChars: htmlToText(it.contentRaw).length, feedContentSha: sha(htmlToText(it.contentRaw)) };
      try {
        const u = new URL(it.link);
        const rb = await robotsFor(u.origin);
        const d = robotsDecision(rb.parsed, u.pathname + u.search);
        rec.robots = { kind: rb.kind, status: rb.status, allowed: d.allowed, rule: d.matched?.pattern ?? null };
        if (!d.allowed) { rec.skipped = 'robots'; manifest.push(rec); continue; }
        const r = await safeGet(it.link, { accept: 'text/html,application/xhtml+xml', minGapMs: Math.max(1000, (d.crawlDelay || 0) * 1000) });
        rec.http = { status: r.status, bytes: r.body.length, truncated: r.truncated, ms: r.ms, redirects: r.chain.length - 1, finalUrl: r.finalUrl, contentType: r.headers['content-type'] || null, xRobotsTag: r.headers['x-robots-tag'] || null, tdmReservation: r.headers['tdm-reservation'] || null };
        if (r.status === 200) fs.writeFileSync(path.join(work, 'pages', id + '.bin'), r.body);
        else rec.skipped = 'http-' + r.status;
        fs.writeFileSync(path.join(work, 'pages', id + '.hdr.json'), JSON.stringify(r.headers));
      } catch (e) { rec.skipped = 'error:' + String(e.code || e.message); }
      console.error(`page ${id}: ${rec.skipped || rec.http.status}`);
      manifest.push(rec);
    }
  }
  fs.writeFileSync(path.join(work, 'pages-manifest.json'), JSON.stringify(manifest, null, 1));
}

function loadPages(work) {
  const manifest = JSON.parse(fs.readFileSync(path.join(work, 'pages-manifest.json'), 'utf8'));
  return manifest.filter((m) => !m.skipped).map((m) => {
    const buf = fs.readFileSync(path.join(work, 'pages', m.id + '.bin'));
    const headers = JSON.parse(fs.readFileSync(path.join(work, 'pages', m.id + '.hdr.json'), 'utf8'));
    return { m, buf, headers };
  });
}

const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };

async function stageBench({ work, args }) {
  const name = args[1];
  const pages = loadPages(work).map((p) => ({ ...p, dec: decodeBody(p.buf, p.headers) }));
  const f = EXTRACTORS[name];
  const times = [];
  let ok = 0;
  const t0 = performance.now();
  for (const p of pages) {
    const t = performance.now();
    try { const r = await f({ html: p.dec.text, url: p.m.http.finalUrl }); if (r?.text?.length >= 300) ok++; } catch { /* counted as failure */ }
    times.push(performance.now() - t);
  }
  console.log(JSON.stringify({ extractor: name, pages: pages.length, ok, totalMs: Math.round(performance.now() - t0), medianMs: +pct(times, 50).toFixed(1), p95Ms: +pct(times, 95).toFixed(1), rssMBAtEnd: Math.round(process.memoryUsage().rss / 1048576) }));
}

async function stageRun({ work, opt }) {
  const pages = loadPages(work);
  const feeds = JSON.parse(fs.readFileSync(path.join(work, 'feeds-sample.json'), 'utf8'));
  const perPage = [];
  const tdmFile = path.join(work, 'tdmrep-cache.json');
  const tdmCache = new Map(fs.existsSync(tdmFile) ? Object.entries(JSON.parse(fs.readFileSync(tdmFile, 'utf8'))) : []);
  const feedByLink = new Map(feeds.flatMap((f) => f.items.map((i) => [i.link, i])));
  for (const { m, buf, headers } of pages) {
    const dec = decodeBody(buf, headers);
    const { document } = parseHTML(dec.text);
    const jl = jsonLdArticles(document);
    const mb = metaBundle(document);
    const dir = parseDirectives(headers, document);
    const origin = new URL(m.link).origin;
    if (!tdmCache.has(origin)) tdmCache.set(origin, await tdmrepFor(origin));
    const ctx = { feedExcerpt: m.feedExcerpt, feedTitle: m.feedTitle };
    const gold = goldText(m, document, jl, feedByLink.get(m.link));
    const rec = {
      id: m.id, outlet: m.outlet, url: m.link, feedTitle: m.feedTitle,
      http: m.http, charset: { label: dec.charset, source: dec.source, mojibakeInHtml: mojibakeCount(dec.text) },
      directives: dir, tdmrepJson: tdmCache.get(origin).present ? { present: true, reserves: tdmCache.get(origin).any1 } : { present: false },
      structured: { jsonLdArticle: jl.length > 0, jsonLdType: jl[0]?.type ?? null, jsonLdBodyChars: Math.max(0, ...jl.map((a) => (a.articleBody || '').length)), jsonLdAuthor: !!jl[0]?.author, jsonLdDate: !!jl[0]?.datePublished, ogImage: !!mb.image, ogDescriptionChars: (mb.description || '').length, amp: !!mb.amp, canonical: !!mb.canonical, htmlLang: mb.lang },
      feed: { excerptChars: m.feedExcerpt.length, contentEncodedChars: m.feedContentChars },
      goldSource: gold?.source ?? null, goldChars: gold?.text.length ?? null,
      extractors: {},
    };
    for (const [name, fn] of Object.entries(EXTRACTORS)) {
      const t = performance.now();
      let res = null; let err = null;
      try { res = await fn({ html: dec.text, url: m.http.finalUrl }); } catch (e) { err = String(e.message).slice(0, 120); }
      const ms = +(performance.now() - t).toFixed(1);
      rec.extractors[name] = { ms, ...(err ? { error: err, ok: false, bodyChars: 0 } : assess(res, ctx)) };
      // an extractor is never scored against a gold it was derived from (jsonld gold vs the jsonld extractor)
      if (gold && !(gold.source === 'jsonld' && name === 'jsonld-articleBody')) rec.extractors[name].gold = goldScore(res?.text || '', gold.text);
    }
    const best = Math.max(...Object.entries(rec.extractors).filter(([k]) => !['og-meta-only', 'jsonld-articleBody'].includes(k)).map(([, v]) => v.bodyChars || 0));
    rec.bestDomBodyChars = best;
    rec.feed.contentEncodedVsBodyRatio = best ? +(m.feedContentChars / best).toFixed(2) : null;
    rec.paywall = detectPaywall(document, jl, best);
    perPage.push(rec);
    console.error(`run ${m.id}: best=${best}`);
  }
  fs.writeFileSync(tdmFile, JSON.stringify(Object.fromEntries(tdmCache)));
  // ------- aggregates
  const byEx = {};
  for (const name of Object.keys(EXTRACTORS)) {
    const rows = perPage.map((p) => p.extractors[name]);
    const okRows = rows.filter((r) => r.ok);
    const sum = (k) => rows.filter((r) => r[k]).length;
    byEx[name] = {
      pages: rows.length, success: okRows.length, successRate: +(okRows.length / rows.length).toFixed(3),
      medianBodyChars: pct(okRows.map((r) => r.bodyChars), 50), medianMs: +pct(rows.map((r) => r.ms), 50).toFixed(1), p95Ms: +pct(rows.map((r) => r.ms), 95).toFixed(1),
      authorRate: +(sum('hasAuthor') / rows.length).toFixed(3), dateRate: +(sum('hasDate') / rows.length).toFixed(3), titleRate: +(sum('hasTitle') / rows.length).toFixed(3),
      gold: (() => { const g = rows.map((r) => r.gold).filter(Boolean); const mean = (k) => (g.length ? +(g.reduce((a, x) => a + x[k], 0) / g.length).toFixed(3) : null); return { pages: g.length, recall: mean('recall'), precision: mean('precision'), f1: mean('f1'), lowPrecisionPages: g.filter((x) => x.precision < 0.7).length, lowRecallPages: g.filter((x) => x.recall < 0.7).length }; })(),
      excerptHitRate: (() => { const e = rows.filter((r) => r.excerptHit !== null && r.excerptHit !== undefined); return e.length ? +(e.filter((r) => r.excerptHit).length / e.length).toFixed(3) : null; })(),
      medianNoiseRatio: pct(okRows.map((r) => r.noiseRatio), 50), mojibakePages: rows.filter((r) => r.mojibake > 0).length, errors: rows.filter((r) => r.error).length,
      // body relative to best DOM extractor for the same page (1.0 = best; <0.5 = under-extraction; >1.3 = probably boilerplate)
      medianVsBest: (() => { const v = perPage.map((p) => (p.bestDomBodyChars ? p.extractors[name].bodyChars / p.bestDomBodyChars : null)).filter((x) => x !== null); return +pct(v, 50).toFixed(2); })(),
    };
  }
  const outlets = {};
  for (const f of feeds) {
    const pp = perPage.filter((p) => p.outlet === f.id);
    const ex = f.items.map((i) => i.stats.excerptChars);
    outlets[f.id] = {
      region: f.region, lang: f.lang, feedType: f.type, feedHttp: f.http?.status ?? null, feedError: f.error ?? null, itemsInFeed: f.itemsInFeed ?? 0,
      robotsKind: f.robots?.kind ?? null, feedCharset: f.charset ?? null,
      excerptChars: { min: Math.min(...ex), median: pct(ex, 50), max: Math.max(...ex) }, feedHasContentEncoded: !!f.feedHasContentEncoded,
      feedFullTextItems: pp.filter((p) => p.feed.contentEncodedVsBodyRatio >= 0.8).length,
      imageInFeed: f.items.filter((i) => i.stats.hasImage).length, imageVia: [...new Set(f.items.filter((i) => i.image).map((i) => i.image.via))],
      pagesFetched: pp.length, pagesOk: pp.filter((p) => p.bestDomBodyChars >= 300).length,
      jsonLdWithBody: pp.filter((p) => p.structured.jsonLdBodyChars >= 300).length, ogImage: pp.filter((p) => p.structured.ogImage).length,
      noaiOrTdm: pp.filter((p) => p.directives.noai || p.directives.tdmReservation || p.tdmrepJson.reserves).length,
      nosnippet: pp.filter((p) => p.directives.nosnippet).length, paywalled: pp.filter((p) => p.paywall.paywalled).length,
    };
  }
  const skipped = JSON.parse(fs.readFileSync(path.join(work, 'pages-manifest.json'), 'utf8')).filter((m) => m.skipped).map((m) => ({ id: m.id, reason: m.skipped, robots: m.robots }));
  // redundant-chain simulation: first extractor in chain whose body >= 300 chars
  const chains = {
    'readability+linkedom only': ['readability+linkedom'],
    'readability+linkedom -> defuddle': ['readability+linkedom', 'defuddle'],
    'readability+linkedom -> defuddle -> jsonld': ['readability+linkedom', 'defuddle', 'jsonld-articleBody'],
    'jsonld -> readability+linkedom -> defuddle -> article-extractor': ['jsonld-articleBody', 'readability+linkedom', 'defuddle', 'article-extractor'],
    'defuddle -> readability+linkedom -> jsonld': ['defuddle', 'readability+linkedom', 'jsonld-articleBody'],
  };
  const chainStats = {};
  for (const [label, order] of Object.entries(chains)) {
    let ok = 0;
    for (const p of perPage) if (order.some((n) => p.extractors[n].ok)) ok++;
    chainStats[label] = { success: ok, of: perPage.length, rate: +(ok / perPage.length).toFixed(3) };
  }
  const goldPages = perPage.filter((p) => p.goldSource);
  const chainQuality = {};
  for (const [label, order] of Object.entries(chains)) {
    // first extractor in the chain whose body is >=300 chars AND is not obviously boilerplate-heavy (precision >= 0.7 vs gold) -- gold used only to score
    let f1 = 0; let picked = {};
    for (const p of goldPages) {
      const first = order.find((n) => p.extractors[n].ok);
      const g = first ? p.extractors[first].gold : null;
      f1 += g ? g.f1 : 0; picked[first ?? 'none'] = (picked[first ?? 'none'] || 0) + 1;
    }
    chainQuality[label] = { goldPages: goldPages.length, meanF1: +(f1 / goldPages.length).toFixed(3), firstPicked: picked };
  }
  const report = {
    generatedAt: new Date().toISOString(), node: process.version, userAgent: UA,
    versions: Object.fromEntries(['@mozilla/readability', 'defuddle', '@extractus/article-extractor', 'linkedom', 'jsdom', 'fast-xml-parser'].map((n) => [n, JSON.parse(fs.readFileSync(path.join(HERE, 'node_modules', n, 'package.json'), 'utf8')).version])),
    note: 'No article text is stored here: only lengths, hashes, booleans (retention rule). successRate = body >= 300 chars.',
    outlets, extractorSummary: byEx, chainSimulation: chainStats, chainQualityVsGold: chainQuality, skippedPages: skipped, pages: perPage,
  };
  fs.writeFileSync(path.resolve(opt('out', path.join(HERE, 'sample-output.json'))), JSON.stringify(report, null, 1));
  console.error('report written');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const c = cli();
  const stages = { sample: stageSample, pages: stagePages, run: stageRun, bench: stageBench };
  if (c.cmd === 'all') { await stageSample(c); await stagePages(c); await stageRun(c); }
  else if (stages[c.cmd]) await stages[c.cmd](c);
  else { console.error('usage: node extract.mjs sample|pages|run|bench <extractor>|all [--work DIR] [--per-feed N] [--out FILE]'); process.exit(2); }
}
