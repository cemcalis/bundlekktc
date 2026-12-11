import { XMLParser } from "fast-xml-parser";
import { decodeEntities } from "./html-text";
import { KKTC_TZ } from "./time";

/** Cut anything after the closing root tag (feeds often have trailing junk/ads/BOM). */
export function truncateAfterRoot(xml: string): string {
  const s = xml.replace(/^﻿/, "").replace(/^[\s\0]+/, "");
  const m = /<(rss|feed|rdf:RDF|urlset|sitemapindex)\b/i.exec(s);
  if (!m) return s;
  const root = m[1] as string;
  const close = new RegExp(`</${root.replace(":", "\\:")}\\s*>`, "ig");
  let last = -1;
  let r: RegExpExecArray | null = close.exec(s);
  while (r) {
    last = r.index + r[0].length;
    r = close.exec(s);
  }
  return last > 0 ? s.slice(0, last) : s;
}
/** Remove characters illegal in XML 1.0 and unescaped bare ampersands that break strict parsers. */
export function sanitizeXml(xml: string): string {
  let out = "";
  for (const ch of xml) {
    const c = ch.codePointAt(0) as number;
    if (c === 9 || c === 10 || c === 13 || (c >= 0x20 && c !== 0xfffe && c !== 0xffff)) out += ch;
  }
  return out.replace(/&(?!(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);)/gi, "&amp;");
}
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  processEntities: true,
  htmlEntities: true,
  removeNSPrefix: false,
  cdataPropName: false, // merge CDATA into text
});
/** Parse XML tolerantly into a plain object tree. Throws on empty/unparseable input. */
export function parseXml(xml: string): Record<string, unknown> {
  const clean = sanitizeXml(truncateAfterRoot(xml));
  if (!clean.trim()) throw new Error("empty xml");
  const out = parser.parse(clean) as Record<string, unknown>;
  if (!out || Object.keys(out).filter((k) => !k.startsWith("?")).length === 0) throw new Error("no xml root");
  return out;
}

export const asArray = <T>(v: T | T[] | undefined | null): T[] =>
  v === undefined || v === null ? [] : Array.isArray(v) ? v : [v];
/** Text content of a node (string | {#text}) with leftover entities decoded once. */
export function textOf(node: unknown): string {
  if (node === undefined || node === null) return "";
  if (typeof node === "string") return decodeLeftover(node);
  if (typeof node === "number" || typeof node === "boolean") return String(node);
  if (Array.isArray(node)) return textOf(node[0]);
  if (typeof node === "object") return textOf((node as Record<string, unknown>)["#text"]);
  return "";
}
function decodeLeftover(s: string): string {
  // double-escaped payloads (&amp;amp;) arrive as "&amp;" after parser decode
  return /&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(s) ? decodeEntities(s) : s;
}
export const attrOf = (node: unknown, name: string): string | undefined => {
  if (node && typeof node === "object" && !Array.isArray(node)) {
    const v = (node as Record<string, unknown>)[`@_${name}`];
    return typeof v === "string" ? v : undefined;
  }
  return undefined;
};
/**
 * Namespace-aware child access: get("content:encoded") also finds a feed that bound the same
 * namespace URI to another prefix is NOT attempted; instead pass alternatives: pick(node, "dc:date", "date").
 */
export function pick(node: unknown, ...names: string[]): unknown {
  if (!node || typeof node !== "object") return undefined;
  const o = node as Record<string, unknown>;
  for (const n of names) if (o[n] !== undefined) return o[n];
  return undefined;
}
/** Atom <link>: choose rel=alternate (or no rel) href. */
export function atomLink(links: unknown): string {
  const arr = asArray(links as unknown);
  let best = "";
  for (const l of arr) {
    const href = attrOf(l, "href") ?? (typeof l === "string" ? l : "");
    const rel = attrOf(l, "rel");
    if (!href) continue;
    if (!rel || rel === "alternate") return href;
    if (!best) best = href;
  }
  return best;
}
/** RSS <link>/<guid> style text, trimmed. */
export const linkText = (n: unknown) => textOf(n).trim();

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};
const ZONES: Record<string, number> = {
  ut: 0,
  utc: 0,
  gmt: 0,
  z: 0,
  est: -300,
  edt: -240,
  cst: -360,
  cdt: -300,
  mst: -420,
  mdt: -360,
  pst: -480,
  pdt: -420,
  eet: 120,
  eest: 180,
  trt: 180,
};

/** Offset (ms) of an IANA zone at a given UTC instant. */
export function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return (
    Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) -
    Math.floor(utcMs / 1000) * 1000
  );
}
/** Interpret wall-clock components in an IANA zone and return the UTC epoch ms. */
export function zonedToUtcMs(
  y: number,
  mo: number,
  d: number,
  h: number,
  mi: number,
  s: number,
  ms: number,
  timeZone: string,
): number {
  const guess = Date.UTC(y, mo, d, h, mi, s, ms);
  let off = zoneOffsetMs(guess, timeZone);
  let t = guess - off;
  const off2 = zoneOffsetMs(t, timeZone);
  if (off2 !== off) {
    off = off2;
    t = guess - off;
  }
  return t;
}
export interface DateParseOptions {
  /** Zone for dates with no offset. Default Europe/Nicosia (KKTC). */
  defaultZone?: string;
}
/**
 * Parse RFC-822/2822 and ISO-8601 dates. Honors explicit offsets; offset-less ("naive") times are
 * interpreted in defaultZone (KKTC). Returns epoch ms, or null.
 */
export function parseFeedDate(input: unknown, o: DateParseOptions = {}): number | null {
  const zone = o.defaultZone ?? KKTC_TZ;
  const raw = textOf(input).trim();
  if (!raw) return null;
  // ISO-8601
  let m =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,9}))?)?)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i.exec(
      raw,
    );
  if (m) {
    const [, y, mo, d, h = "0", mi = "0", s = "0", frac = "0", tz] = m;
    const ms = Math.round(Number(`0.${frac}`) * 1000);
    if (tz) {
      const off = tz.toUpperCase() === "Z" ? 0 : offsetFrom(tz);
      return Date.UTC(+y!, +mo! - 1, +d!, +h, +mi, +s, ms) - off * 60_000;
    }
    return zonedToUtcMs(+y!, +mo! - 1, +d!, +h, +mi, +s, ms, zone);
  }
  // RFC-822: [Day,] D Mon YYYY [HH:MM[:SS]] [zone]
  m =
    /^(?:[A-Za-z]{3,9},?\s+)?(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s-]+(\d{2,4})(?:[\s,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*(?:([+-]\d{2}:?\d{2})|\(?([A-Za-z]{1,5})\)?)?\s*(?:\(.*\))?$/.exec(
      raw,
    );
  if (m) {
    const [, d, mon, yr, h = "0", mi = "0", s = "0", num, name] = m;
    const mIdx = MONTHS[mon!.slice(0, 3).toLowerCase()];
    if (mIdx === undefined) return null;
    let y = +yr!;
    if (yr!.length === 2) y += y < 50 ? 2000 : 1900;
    if (num) return Date.UTC(y, mIdx, +d!, +h, +mi, +s) - offsetFrom(num) * 60_000;
    if (name) {
      const off = ZONES[name.toLowerCase()];
      if (off !== undefined) return Date.UTC(y, mIdx, +d!, +h, +mi, +s) - off * 60_000;
    }
    return zonedToUtcMs(y, mIdx, +d!, +h, +mi, +s, 0, zone);
  }
  // DD.MM.YYYY HH:MM (common in KKTC pages)
  m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(raw);
  if (m) {
    const [, d, mo, y, h = "0", mi = "0", s = "0"] = m;
    return zonedToUtcMs(+y!, +mo! - 1, +d!, +h, +mi, +s, 0, zone);
  }
  const t = Date.parse(raw);
  return Number.isNaN(t) ? null : t;
}
function offsetFrom(tz: string): number {
  const sign = tz[0] === "-" ? -1 : 1;
  const digits = tz.slice(1).replace(":", "");
  const hh = +digits.slice(0, 2);
  const mm = digits.length > 2 ? +digits.slice(2, 4) : 0;
  return sign * (hh * 60 + mm);
}
