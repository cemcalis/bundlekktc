/** Plain-text helpers. Excerpt caps per docs/CONTENT-POLICY.md: 300 stored, 180 displayed. */
export const EXCERPT_STORE_MAX = 300;
export const EXCERPT_DISPLAY_MAX = 180;

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  copy: "©",
  reg: "®",
  trade: "™",
  euro: "€",
  pound: "£",
  bull: "•",
  middot: "·",
  deg: "°",
  times: "×",
};
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, ent: string) => {
    if (ent[0] === "#") {
      const cp =
        ent[1] === "x" || ent[1] === "X"
          ? Number.parseInt(ent.slice(2), 16)
          : Number.parseInt(ent.slice(1), 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return "";
      return String.fromCodePoint(cp);
    }
    return NAMED[ent.toLowerCase()] ?? m;
  });
}
const BLOCK =
  /<\/?(p|div|br|li|ul|ol|h[1-6]|tr|table|blockquote|section|article|figure|figcaption)\b[^>]*>/gi;
export function stripTags(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|iframe|svg)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(BLOCK, " ")
    .replace(/<[^>]*>/g, "");
}
export function collapseWhitespace(s: string): string {
  return s.replace(/[\s\u00a0\u200b\u2028\u2029\ufeff]+/g, " ").trim();
}
const SUFFIX_PATTERNS: RegExp[] = [
  /\s*(?:The|This) (?:post|article)\s.{0,200}?\s(?:appeared first on|first appeared on)\s.{0,120}$/i,
  /\s*(?:appeared first on|first appeared on)\s+[^.]{0,100}\.?$/i,
  /\s*(?:devamı|devamını oku|haberin devamı|daha fazla oku|read more|continue reading|devamı için tıklayın)\s*(?:[»›>…]|\.{2,}|\[…\]|\[\.\.\.\])*\s*$/i,
  /\s*\[(?:…|\.\.\.|&#8230;)\]\s*$/,
  /\s*\(?(?:Fotoğraf|Foto|Photo|Görsel|Kaynak)\s*:\s*[^.]{0,60}\)?\s*$/i,
];
const TRACKING = /\b(?:https?:\/\/)?[^\s]*[?&](?:utm_[a-z]+|fbclid|gclid|mc_eid|igshid)=[^\s]*/gi;
/** Remove 'appeared first on' style feed suffixes, "devamı" tails and tracking URLs. */
export function removeJunk(s: string): string {
  let out = s.replace(TRACKING, "");
  for (let i = 0; i < 2; i++) for (const re of SUFFIX_PATTERNS) out = out.replace(re, "");
  return collapseWhitespace(out);
}
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  // decode twice to handle double-encoded feeds (&amp;lt;p&amp;gt;), but strip tags between passes
  let t = decodeEntities(stripTags(html));
  if (/<\/?[a-z][^>]*>/i.test(t)) t = decodeEntities(stripTags(t));
  return removeJunk(t);
}
/** Truncate at a word boundary and append an ellipsis; result length <= max (ellipsis included). */
export function truncateWords(s: string, max: number, ellipsis = "…"): string {
  const t = collapseWhitespace(s);
  if (t.length <= max) return t;
  const budget = Math.max(0, max - ellipsis.length);
  let cut = t.slice(0, budget + 1);
  const sp = cut.lastIndexOf(" ");
  cut = sp > budget * 0.5 ? cut.slice(0, sp) : cut.slice(0, budget);
  cut = cut.replace(/[\s,;:\-–—.!?]+$/u, "");
  // never leave a lone surrogate half
  if (/[\ud800-\udbff]$/.test(cut)) cut = cut.slice(0, -1);
  return cut + ellipsis;
}
export interface ExcerptOptions {
  /** hard cap for stored excerpt (default 300) */
  max?: number;
  /** publisher-declared max-snippet; effective cap = min(maxSnippet, max) */
  maxSnippet?: number | null;
  /** headline to drop if the excerpt merely repeats it */
  title?: string;
}
/** Stored excerpt: sanitized plain text from feed description, <= 300 chars. Empty string if none. */
export function buildExcerpt(html: string | null | undefined, o: ExcerptOptions = {}): string {
  let cap = o.max ?? EXCERPT_STORE_MAX;
  if (o.maxSnippet !== undefined && o.maxSnippet !== null && o.maxSnippet >= 0)
    cap = Math.min(cap, o.maxSnippet);
  if (cap === 0) return "";
  const text = htmlToText(html);
  if (o.title && text && normalizeCmp(text) === normalizeCmp(o.title)) return "";
  return truncateWords(text, cap);
}
/** Display excerpt (default 180) derived from stored excerpt. */
export function displayExcerpt(stored: string | null | undefined, max = EXCERPT_DISPLAY_MAX): string {
  return stored ? truncateWords(stored, max) : "";
}
const normalizeCmp = (s: string) =>
  collapseWhitespace(s)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
