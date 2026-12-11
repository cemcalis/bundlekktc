/**
 * Card teaser text. Rules (real-content review, round 9):
 *  - never open with the generic extractive attribution ("A, B ve C haberlerine göre: ...", the source chips on
 *    the card already say who reported it);
 *  - end on a sentence boundary when one fits, otherwise on a whole word (never mid-word, never on a dangling
 *    "ve" / "ile" / "bir"), and add an ellipsis only when something was cut;
 *  - never repeat the headline.
 * Pure string functions, no I/O.
 */

const ABBREV = new Set([
  "dr",
  "prof",
  "doç",
  "doc",
  "av",
  "yrd",
  "sn",
  "st",
  "no",
  "vb",
  "vs",
  "yy",
  "müh",
  "uzm",
  "op",
  "bşk",
  "gen",
  "alb",
  "alm",
  "mr",
  "mrs",
  "ms",
  "jr",
  "sr",
  "inc",
  "ltd",
  "şti",
  "a.ş",
  "tel",
  "cad",
  "sok",
  "mah",
  "bkz",
  "örn",
  "yak",
  "sy",
  "hz",
  "kmr",
]);

/** Words that must not be the last word of a cut teaser. */
const DANGLING = new Set([
  "ve",
  "ile",
  "de",
  "da",
  "ki",
  "bir",
  "bu",
  "şu",
  "için",
  "gibi",
  "ama",
  "fakat",
  "çünkü",
  "olarak",
  "ise",
  "veya",
  "ya",
  "ayrıca",
  "and",
  "or",
  "the",
  "a",
  "an",
  "of",
  "to",
  "in",
  "on",
  "for",
  "with",
  "at",
]);

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
const fold = (s: string) =>
  s
    .toLocaleLowerCase("tr")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** "KKTC Enformasyon Dairesi (X), Y ve Z haberlerine göre: ..." -> "..." (extractive fallback prefix). */
const ATTRIBUTION_COLON =
  /^(?<names>[^:]{2,220}?)\s+(?:haber(?:ine|lerine|inde|lerinde|e)|haberlere|(?:edinilen\s+)?bilgiye)\s+göre\s*[:,\-–—]?\s+(?<rest>\S.*)$/su;
/** "Akşam'a göre ..." (AI summaries): only when the name is one of the story's own sources. */
const ATTRIBUTION_DATIVE =
  /^(?<name>[\p{L}\p{N}.&' -]{2,40}?)['’](?:a|e|ya|ye|na|ne)\s+göre,?\s+(?<rest>\S.*)$/su;
/** "... Sözcü haberine göre." (trailing attribution) */
const ATTRIBUTION_TRAIL = /^(?<rest>.{30,}?[.!?…])\s+(?:\p{Lu}[\p{L}.]*\s+){0,3}haberine göre\.?$/su;

/** True when the text is clearly English (Turkish pages must not show English teasers). */
export function looksEnglish(text: string): boolean {
  if (/[çğışöüÇĞİŞÖÜ]/.test(text)) return false;
  const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
  const en = new Set([
    "the",
    "and",
    "of",
    "to",
    "in",
    "is",
    "for",
    "with",
    "that",
    "has",
    "have",
    "could",
    "an",
    "are",
    "was",
    "by",
  ]);
  const n = words.filter((w) => en.has(w)).length;
  return n >= 1 && n / words.length >= 0.1;
}

const knownSource = (name: string, sources: string[]) => {
  const n = fold(name);
  return n.length > 2 && sources.some((s) => s === n || s.includes(n) || n.includes(s));
};

export function stripAttribution(
  text: string,
  sourceNames: string[] = [],
): { text: string; stripped: boolean } {
  const t = collapse(text);
  const srcs = sourceNames.map(fold).filter((x) => x.length > 2);
  const trail = ATTRIBUTION_TRAIL.exec(t)?.groups?.rest;
  if (trail) return { text: trail, stripped: true };
  const m = ATTRIBUTION_COLON.exec(t);
  const names = m?.groups?.names;
  const rest = m?.groups?.rest;
  // the prefix must be a list of source names, not a whole earlier sentence
  if (m && names && rest && !/[.!?]\s+\p{Lu}/u.test(names)) return { text: rest, stripped: true };
  const d = ATTRIBUTION_DATIVE.exec(t)?.groups;
  if (d?.name && d.rest && knownSource(d.name, srcs)) return { text: d.rest, stripped: true };
  return { text: t, stripped: false };
}

function isBoundary(text: string, i: number): boolean {
  // text[i] is . ! ? ; a boundary needs a sentence-looking start after it (capital, digit, quote) or the end
  const after = text.slice(i + 1);
  if (!/^["'”’)\]]*(?:\s+["'“‘([]*[\p{Lu}\d]|$)/u.test(after)) return false;
  if (text[i] !== ".") return true;
  const before = text.slice(0, i);
  if (/(?:^|\s)\d{1,2}$/.test(before)) return false; // "3. Aralık", "1. Lig"
  const word = (/([\p{L}.]+)$/u.exec(before)?.[1] ?? "").toLocaleLowerCase("tr");
  if (word.length === 1) return false; // initials: "M. Ali"
  return !ABBREV.has(word.replace(/\.$/, ""));
}

/** Sentences of `text`, keeping the closing punctuation. */
export function splitSentences(text: string): string[] {
  const t = collapse(text);
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if ((c === "." || c === "!" || c === "?") && isBoundary(t, i)) {
      let end = i + 1;
      while (end < t.length && /["'”’)\]]/.test(t[end] as string)) end++;
      out.push(t.slice(start, end).trim());
      start = end;
      i = end - 1;
    }
  }
  const tail = t.slice(start).trim();
  if (tail) out.push(tail);
  return out;
}

/** Cut at a word boundary (never mid-word), drop dangling function words, append an ellipsis. */
export function cutAtWord(text: string, max: number): string {
  const t = collapse(text);
  if (t.length <= max) return t;
  const budget = Math.max(1, max - 1);
  let cut = t.slice(0, budget + 1);
  const sp = cut.lastIndexOf(" ");
  // a word that is already complete at the budget edge (next char is a space) is kept
  cut = t[budget] === " " ? t.slice(0, budget) : sp > 0 ? cut.slice(0, sp) : cut.slice(0, budget);
  const words = cut.replace(/[\s,;:\-–—(]+$/u, "").split(" ");
  while (words.length > 3 && DANGLING.has((words.at(-1) as string).toLocaleLowerCase("tr"))) words.pop();
  const out = words
    .join(" ")
    .replace(/[\s,;:\-–—(.]+$/u, "")
    .replace(/[\ud800-\udbff]$/, "");
  return `${out}…`;
}

function capitalize(s: string): string {
  const c = s[0];
  if (!c || c !== c.toLowerCase() || c === c.toUpperCase()) return s;
  if (s[1] && s[1] !== s[1].toLowerCase()) return s; // iPhone, eBay
  const tr = /[çğıöşüÇĞİÖŞÜ]/.test(s) ? "tr" : "en-US";
  return c.toLocaleUpperCase(tr) + s.slice(1);
}

/** The source's own truncation ("…", "[…]") may have cut mid-word: drop the partial last token. */
function dropSourceCut(text: string): { text: string; cut: boolean } {
  const m = /^(.*?)\s*(?:…|\.{3}|\[…\])$/su.exec(text);
  const body = m?.[1];
  if (!body) return { text, cut: false };
  // stored excerpts are capped at 300 characters: a long one that ends in an ellipsis was cut by length
  if (text.length >= 280 && /\s/.test(body)) return { text: body.replace(/\s+\S+$/u, ""), cut: true };
  return { text: body, cut: true };
}

export interface TeaserInput {
  /** AI (or extractive) story summary, when one is allowed */
  summary?: string | null;
  /** lead article excerpt (already policy-filtered) */
  excerpt?: string | null;
  headline?: string | null;
  /** names of the story's sources (lets "Akşam'a göre ..." be recognised as attribution) */
  sourceNames?: string[];
  /** reader language: an English teaser is dropped on a Turkish page */
  locale?: string;
  max?: number;
}

/** One or two whole sentences, at most `max` characters, never starting with generic attribution. */
export function buildTeaser({
  summary,
  excerpt,
  headline,
  sourceNames,
  locale,
  max = 180,
}: TeaserInput): string {
  const raw = collapse(summary || excerpt || "");
  if (!raw) return "";
  const { text: noAttr, stripped } = stripAttribution(raw, sourceNames);
  // SEO-style "canlı izle" strings are not a summary; a foreign-language one does not belong on this page
  if (/canlı\s+[iİ]zle|nereden izlenir|hangi kanalda/iu.test(noAttr)) return "";
  if (locale === "tr" && looksEnglish(noAttr)) return "";
  let { text, cut } = dropSourceCut(noAttr);
  if (headline) {
    const h = fold(headline);
    const f = fold(text);
    if (f === h) return "";
    if (h.length >= 24 && f.startsWith(h)) {
      // the excerpt repeats the headline and then continues: keep only the continuation
      const tokens = text.split(" ");
      let used = 0;
      let acc = "";
      while (used < tokens.length && fold(acc).length < h.length) acc += ` ${tokens[used++]}`;
      const r = collapse(
        tokens
          .slice(used)
          .join(" ")
          .replace(/^[\s.:,\-–—]+/u, ""),
      );
      if (r.length < 30) return "";
      text = capitalize(r);
    }
  }
  if (stripped) text = capitalize(text);
  const sentences = splitSentences(text);
  let out = sentences[0] ?? text;
  // a very short first sentence reads better with the second one
  const second = sentences[1];
  if (out.length < 50 && second && `${out} ${second}`.length <= max) out = `${out} ${second}`;
  if (out.length > max) return cutAtWord(out, max);
  // the source's own cut leaves no sentence end: make that visible, but on a whole word
  if (cut && sentences.length === 1 && !/[.!?]["”’)]?$/.test(out))
    return `${out.replace(/[\s,;:\-–—]+$/u, "")}…`;
  return out;
}
