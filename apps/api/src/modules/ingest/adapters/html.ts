import type { FeedConfig } from "@ada/shared";
import * as cheerio from "cheerio";
import { collapseWhitespace, parseFeedDate, zonedToUtcMs } from "../../../lib";
import type { ImageCandidate, RawItem } from "../types";
import { makeAdapter } from "./common";

type Html = NonNullable<FeedConfig["html"]>;

/**
 * Selector DSL used by the catalog: `css`, `css@attr`, `css@style(prop url)` (url(...) inside an
 * inline style property). Without `@attr`, links read `href`, images read `src`/`data-src`, text reads text.
 */
export interface SelectorSpec {
  css: string;
  attr: string | null;
  styleProp: string | null;
}
export function parseSelector(spec: string | null | undefined): SelectorSpec | null {
  const s = (spec ?? "").trim();
  if (!s) return null;
  const m = /^(.*?)@([a-zA-Z_:-]+)(?:\(([^)]*)\))?$/.exec(s);
  if (!m) return { css: s, attr: null, styleProp: null };
  const css = (m[1] ?? "").trim();
  const attr = m[2] as string;
  const arg = m[3]?.trim();
  if (attr === "style" && arg) return { css, attr: "style", styleProp: arg.split(/\s+/)[0] ?? null };
  return { css, attr, styleProp: null };
}

const MONTHS_TR = [
  "ocak",
  "subat",
  "mart",
  "nisan",
  "mayis",
  "haziran",
  "temmuz",
  "agustos",
  "eylul",
  "ekim",
  "kasim",
  "aralik",
];
const MONTHS_EN = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

function monthIndex(name: string): number {
  const n = name
    .toLowerCase()
    .replace(/[ıİ]/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");
  let i = MONTHS_TR.findIndex((m) => m === n || m.startsWith(n.slice(0, 3)));
  if (i < 0) i = MONTHS_EN.findIndex((m) => m === n || m.startsWith(n.slice(0, 3)));
  return i;
}

const REL_UNITS: Array<[RegExp, number]> = [
  [/^(?:sn|saniye|second|sec)/, 1000],
  [/^(?:dk|dak|min)/, 60_000],
  [/^(?:sa|hour|hr|h$)/, 3_600_000],
  [/^(?:gun|day|d$)/, 86_400_000],
  [/^(?:hafta|week|w$)/, 604_800_000],
];

/**
 * Relative stamps shown on list pages: "21 dakika önce", "3 saat önce", "2 gün önce", "5 minutes ago",
 * "az önce" / "just now". Precision is the unit shown; null when the text is not a relative stamp.
 */
export function parseRelativeTime(text: string, now: number): number | null {
  const t = collapseWhitespace(text)
    .toLowerCase()
    .replace(/[ıİ]/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c");
  if (/^(?:az once|simdi|just now|now)\b/.test(t)) return now;
  const m = /(\d+)\s*([a-z]+)\s*(?:once|ago)\b/.exec(t);
  if (!m) return null;
  const unit = REL_UNITS.find(([re]) => re.test(m[2] as string));
  return unit ? now - Number(m[1]) * unit[1] : null;
}

/** Parse a date string using Unicode-ish tokens (dd.MM.yyyy HH:mm:ss, d MMMM yyyy ...) in `zone`. */
export function parseDateWithFormat(
  text: string,
  format: string | null,
  zone: string,
  now: number = Date.now(),
): number | null {
  const t = collapseWhitespace(text);
  if (!t) return null;
  const rel = parseRelativeTime(t, now);
  if (rel !== null) return rel;
  if (format) {
    const groups: string[] = [];
    const re = format
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\s+/g, "\\s*")
      .replace(/yyyy|MMMM|MMM|MM|dd|HH|mm|ss|yy|M|d|H/g, (tok) => {
        groups.push(tok);
        if (tok === "MMMM" || tok === "MMM") return "([\\p{L}]+)";
        if (tok === "yyyy") return "(\\d{4})";
        if (tok.length === 2) return "(\\d{2})";
        return "(\\d{1,2})";
      });
    const m = new RegExp(re, "u").exec(t);
    if (m) {
      let y = 1970;
      let mo = 0;
      let d = 1;
      let h = 0;
      let mi = 0;
      let s = 0;
      groups.forEach((g, i) => {
        const v = m[i + 1] as string;
        if (g === "yyyy") y = +v;
        else if (g === "yy") y = 2000 + +v;
        else if (g === "MM" || g === "M") mo = +v - 1;
        else if (g === "MMMM" || g === "MMM") mo = monthIndex(v);
        else if (g === "dd" || g === "d") d = +v;
        else if (g === "HH" || g === "H") h = +v;
        else if (g === "mm") mi = +v;
        else if (g === "ss") s = +v;
      });
      if (mo >= 0 && mo <= 11 && d >= 1 && d <= 31) return zonedToUtcMs(y, mo, d, h, mi, s, 0, zone);
    }
  }
  const iso = parseFeedDate(t, { defaultZone: zone });
  if (iso !== null) return iso;
  const tr = /(\d{1,2})\s+([\p{L}]+)\s+(\d{4})(?:[,\s]+(\d{1,2}):(\d{2}))?/u.exec(t);
  if (tr) {
    const mo = monthIndex(tr[2] as string);
    if (mo >= 0)
      return zonedToUtcMs(
        +(tr[3] as string),
        mo,
        +(tr[1] as string),
        +(tr[4] ?? 0),
        +(tr[5] ?? 0),
        0,
        0,
        zone,
      );
  }
  const dmy = /(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\D+(\d{1,2}):(\d{2}))?/.exec(t);
  if (dmy)
    return zonedToUtcMs(
      +(dmy[3] as string),
      +(dmy[2] as string) - 1,
      +(dmy[1] as string),
      +(dmy[4] ?? 0),
      +(dmy[5] ?? 0),
      0,
      0,
      zone,
    );
  return null;
}

/** url(...) value of a CSS property inside an inline style (handles quotes, spaces, entities). */
export function styleUrl(style: string, prop: string): string | null {
  const decl = new RegExp(`${prop.replace(/[-]/g, "\\-")}\\s*:\\s*([^;]*)`, "i").exec(style);
  const v = decl?.[1];
  if (!v) return null;
  const m = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/i.exec(v);
  const u = (m?.[1] ?? m?.[2] ?? m?.[3] ?? "").trim();
  return u ? encodeUrlLoose(u) : null;
}

/** Percent-encode spaces and non-ASCII (TAK slider URLs) without double-encoding. */
export function encodeUrlLoose(u: string): string {
  try {
    return new URL(u).toString();
  } catch {
    return u.replace(/ /g, "%20");
  }
}

type $El = ReturnType<cheerio.CheerioAPI>;

function pickValue($: cheerio.CheerioAPI, scope: $El, spec: SelectorSpec | null, defaults: string[]): string {
  if (!spec) return "";
  const el = spec.css === "" || spec.css === "&" ? scope : scope.find(spec.css).first();
  const node = el.length ? el : scope.is(spec.css) ? scope : el;
  if (!node.length) return "";
  if (spec.attr === "style" && spec.styleProp)
    return styleUrl(node.attr("style") ?? "", spec.styleProp) ?? "";
  if (spec.attr) return (node.attr(spec.attr) ?? "").trim();
  for (const a of defaults) {
    const v = node.attr(a);
    if (v) return v.trim();
  }
  if (defaults.length === 0) return collapseWhitespace(node.text());
  return "";
}

/** CSS-selector list pages (sites without feeds). Cheerio = htmlparser2/parse5 + css-select: tolerant of broken markup. */
export function parseHtmlList(
  body: string,
  feed: FeedConfig,
  base: string,
  now: number = Date.now(),
): RawItem[] {
  const cfg = feed.html as Html | null;
  if (!cfg) throw new Error("html feed without html block");
  const $ = cheerio.load(body);
  const linkSpec = parseSelector(cfg.linkSelector);
  const titleSpec = parseSelector(cfg.titleSelector);
  const imgSpec = parseSelector(cfg.imageSelector);
  const dateSpec = parseSelector(cfg.dateSelector);
  const out: RawItem[] = [];
  for (const el of $(cfg.itemSelector).toArray()) {
    const scope = $(el);
    const href = pickValue($, scope, linkSpec, ["href"]);
    if (!href || href.startsWith("#") || /^javascript:/i.test(href)) continue;
    let url: string;
    try {
      url = new URL(href, base).toString();
    } catch {
      continue;
    }
    let title = titleSpec ? pickValue($, scope, titleSpec, []) : "";
    if (!title && linkSpec) {
      const a = scope.find(linkSpec.css).first();
      title = collapseWhitespace(a.attr("title") || a.text());
    }
    if (!title) continue;
    const images: ImageCandidate[] = [];
    if (imgSpec) {
      const raw = pickValue($, scope, imgSpec, ["src", "data-src", "data-lazy-src"]);
      if (raw) {
        try {
          images.push({ url: new URL(raw, base).toString(), kind: "feed" });
        } catch {
          /* ignore */
        }
      }
    }
    let publishedAt: number | null = null;
    if (dateSpec) {
      const node = scope.find(dateSpec.css).first();
      const text = dateSpec.attr
        ? pickValue($, scope, dateSpec, [])
        : (node.attr("datetime") ?? "") || collapseWhitespace(node.text());
      publishedAt = parseDateWithFormat(text, cfg.dateFormat, cfg.dateTimeZone || feed.dateTimeZone, now);
    }
    out.push({
      guid: null,
      url,
      title,
      descriptionHtml: null,
      contentHtml: null,
      publishedAt,
      modifiedAt: null,
      author: null,
      categories: [],
      images,
    });
  }
  return out;
}

export const htmlAdapter = makeAdapter(
  "html",
  (body, feed, ctx) => parseHtmlList(body, feed, feed.html?.listUrl ?? feed.url, ctx.now),
  { accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1" },
);
