/** Pure text fitting for <title> and meta descriptions (Turkish-safe, word-boundary cuts). */

export const TITLE_MAX = 65;
export const DESC_MIN = 140;
export const DESC_MAX = 160;
const ELLIPSIS = "…";

/** Collapse whitespace and strip tags/entities-lite so feed text can never leak markup into meta. */
export function cleanText(input: string): string {
  return input
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Characters we never want to end a cut on: dangling punctuation and Turkish connectors. */
const DANGLING_END = /[\s,;:\-–—(“"'‘’]+$/u;
const DANGLING_WORDS = new Set([
  "ve",
  "ile",
  "ama",
  "ki",
  "de",
  "da",
  "bir",
  "için",
  "gibi",
  "ya",
  "veya",
  "ise",
]);

/**
 * Cut `text` to at most `max` characters (the ellipsis counts) on a word boundary.
 * Returns the text unchanged when it already fits. Never leaves a dangling connector.
 */
export function cutOnWord(text: string, max: number): string {
  const t = cleanText(text);
  if (t.length <= max) return t;
  const room = max - ELLIPSIS.length;
  let cut = t.slice(0, room + 1);
  const space = cut.lastIndexOf(" ");
  // Only back off to a word boundary when it does not throw away most of the text.
  cut = space > room * 0.6 ? cut.slice(0, space) : cut.slice(0, room);
  cut = cut.replace(DANGLING_END, "");
  for (;;) {
    const m = cut.match(/\s(\S+)$/u);
    if (!m || !DANGLING_WORDS.has((m[1] as string).toLocaleLowerCase("tr-TR"))) break;
    cut = cut.slice(0, m.index).replace(DANGLING_END, "");
  }
  return `${cut}${ELLIPSIS}`;
}

/** `{headline} | {brand}` kept within `max` characters; the headline gives way, never the brand. */
export function fitTitle(headline: string, brandName: string, max = TITLE_MAX): string {
  const suffix = ` | ${brandName}`;
  let head = cleanText(headline);
  if (head.endsWith(suffix)) head = head.slice(0, -suffix.length);
  if (head.length + suffix.length <= max) return `${head}${suffix}`;
  return `${cutOnWord(head, max - suffix.length)}${suffix}`;
}

/**
 * Meta description of 140-160 characters. Longer text is cut on a word boundary; shorter text is
 * topped up with `fillers` (whole sentences, in order) while they fit. Never exceeds `DESC_MAX`.
 */
export function fitDescription(
  text: string,
  fillers: string[] = [],
  opts: { min?: number; max?: number } = {},
): string {
  const min = opts.min ?? DESC_MIN;
  const max = opts.max ?? DESC_MAX;
  let out = cleanText(text);
  if (out.length > max) return cutOnWord(out, max);
  for (const f of fillers) {
    if (out.length >= min) break;
    const add = cleanText(f);
    if (!add) continue;
    const joined = out ? `${out}${/[.!?…]$/u.test(out) ? "" : "."} ${add}` : add;
    out = joined.length <= max ? joined : cutOnWord(joined, max);
  }
  return out;
}
