/** Clean text for meta tags: NFC (so "İ" is one code unit), no control chars, single spaces. */
export function cleanText(s: string): string {
  return (
    s
      .normalize("NFC")
      // biome-ignore lint/suspicious/noControlCharactersInRegex: strip control characters from feed text
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

const TRAIL = /[\s,;:.\-–—/|(]+$/u;

/**
 * Cut `text` to at most `max` UTF-16 units on a word boundary; adds "…" when it cut. Never splits a
 * word, never leaves dangling punctuation before the ellipsis, never exceeds `max` including "…".
 */
export function cutOnWord(text: string, max: number, ellipsis = "…"): string {
  const t = cleanText(text);
  if (t.length <= max) return t;
  const room = max - ellipsis.length;
  const slice = t.slice(0, room + 1);
  // cut at the last space within the room; if the next char is a space we are exactly on a boundary
  let end = slice.endsWith(" ") ? room : slice.lastIndexOf(" ");
  if (end < room * 0.5) end = room; // a very long first word: hard cut
  return `${t.slice(0, end).replace(TRAIL, "")}${ellipsis}`;
}

/** `{headline} | {brand}` with the headline cut so the whole title stays within `max` (default 65). */
export function fitTitle(
  template: string,
  vars: Record<string, string>,
  headlineKey: string,
  max = 65,
): string {
  const full = fill(template, vars);
  if (full.length <= max) return full;
  const overhead = fill(template, { ...vars, [headlineKey]: "" }).length;
  return fill(template, {
    ...vars,
    [headlineKey]: cutOnWord(vars[headlineKey] ?? "", Math.max(10, max - overhead)),
  });
}

export function fill(template: string, vars: Record<string, string>): string {
  return cleanText(template.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? ""));
}

/**
 * Meta description of 140-160 characters: the page's own summary first, then template sentences
 * until the minimum is reached, then a sentence-aware cut at 160.
 */
export function fitDescription(base: string, fillers: string[], min = 140, max = 160): string {
  let out = cleanText(base);
  if (out && !/[.!?…]$/u.test(out)) out += ".";
  for (const f of fillers) {
    if (out.length >= min) break;
    const piece = cleanText(f);
    if (piece) out = out ? `${out} ${piece}` : piece;
  }
  if (out.length <= max) return out;
  // prefer ending on a sentence boundary inside [min, max]
  const window = out.slice(0, max + 1);
  let best = -1;
  for (const m of window.matchAll(/[.!?](?=\s|$)/gu)) {
    const i = (m.index ?? 0) + 1;
    if (i >= min && i <= max) best = i;
  }
  if (best > 0) return out.slice(0, best).trim();
  return cutOnWord(out, max);
}

/** Later of two ISO-8601 timestamps (same-format strings compare chronologically). */
export const laterIso = (a: string, b: string): string => (a.localeCompare(b) >= 0 ? a : b);
/** Earlier of two ISO-8601 timestamps. */
export const earlierIso = (a: string, b: string): string => (a.localeCompare(b) <= 0 ? a : b);
