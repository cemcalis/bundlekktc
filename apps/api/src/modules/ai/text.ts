import { foldTr } from "@ada/shared";

/** Words of a text (letters/digits incl. inner apostrophes/dots/commas in numbers), original casing. */
export function rawWords(text: string): string[] {
  return text.match(/[\p{L}\p{N}]+(?:['’.,][\p{L}\p{N}]+)*/gu) ?? [];
}

export function wordCount(text: string): number {
  return text.trim() === "" ? 0 : (text.trim().match(/\S+/gu)?.length ?? 0);
}

/** Folded word tokens for comparison (apostrophe suffixes stripped, punctuation dropped). */
export function foldedTokens(text: string): string[] {
  return foldTr(text)
    .replace(/[’']/gu, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** Sentence split tuned for news prose; keeps decimals and common abbreviations together. */
export function splitSentences(text: string): string[] {
  const t = text.replace(/\s+/gu, " ").trim();
  if (!t) return [];
  const out: string[] = [];
  let cur = "";
  const parts = t.split(/(?<=[.!?…])\s+(?=[\p{Lu}0-9"“‘'(])/u);
  for (const p of parts) {
    if (/\b(?:Dr|Prof|Doç|Av|Sn|St|vb|vs|Yrd|Bşk|No|Tel)\.$/u.test(p) && cur === "") {
      cur = p;
      continue;
    }
    out.push(cur ? `${cur} ${p}` : p);
    cur = "";
  }
  if (cur) out.push(cur);
  return out.map((s) => s.trim()).filter((s) => s.length > 0);
}

export const STOPWORDS = new Set(
  (
    "ve veya ile bir bu su o icin ama fakat ancak gibi daha cok en de da mi mu ki ne nasil neden hangi kim " +
    "olarak olan oldu olduğu oldugu etti edildi edilen var yok her tum bazi diger sonra once kadar gore " +
    "ise ya hem the a an of to in on at for and or is are was were by with from as that this it be has have had " +
    "bugun dun yarin ilgili hakkinda uzerine ayrica yine ise icin mı"
  ).split(" "),
);

export const contentTokens = (text: string): string[] =>
  foldedTokens(text).filter((t) => t.length > 2 && !STOPWORDS.has(t));

/** Normalize a numeric token: "1.250" -> "1250", "12,5" -> "12.5". */
export function normalizeNumber(raw: string): string {
  let s = raw.replace(/[’']/gu, "");
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/u.test(s)) s = s.replace(/\./gu, "");
  else if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/u.test(s)) s = s.replace(/,/gu, "");
  return s.replace(",", ".");
}

/** Numbers (digits, with separators / percent handled by the digit part) in text. */
export function extractNumbers(text: string): string[] {
  const m = text.match(/\d+(?:[.,]\d+)*/gu) ?? [];
  return [...new Set(m.map(normalizeNumber))];
}

const MONTHS = [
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
const WEEKDAYS = ["pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi", "pazar"];

/** Date words (months, weekdays) that need grounding when used. */
export function extractDateWords(text: string): string[] {
  const out = new Set<string>();
  for (const t of foldedTokens(text)) {
    const m = MONTHS.find((x) => t === x || (t.startsWith(x) && t.length - x.length <= 4 && x.length >= 4));
    if (m) out.add(m);
    else if (WEEKDAYS.includes(t)) out.add(t);
  }
  return [...out];
}

/**
 * Proper nouns: capitalized words that are not sentence-initial, plus acronyms (>= 2 capitals).
 * Returns folded stems (suffix after an apostrophe dropped). Quote marks open a "sentence" too.
 */
export function extractProperNouns(text: string): string[] {
  const out = new Set<string>();
  const sentences = text.split(/(?<=[.!?…:])\s+|\n+/u);
  for (const sent of sentences) {
    const words = sent.match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) ?? [];
    words.forEach((w, i) => {
      const stem = w.split(/['’]/u)[0] ?? w;
      if (stem.length < 2) return;
      const isAcronym = /^\p{Lu}{2,}$/u.test(stem);
      const isCap = /^\p{Lu}/u.test(stem) && /\p{Ll}/u.test(stem);
      if (isAcronym || (isCap && i > 0)) out.add(foldTr(stem));
    });
  }
  return [...out];
}

/** A folded token "matches" a corpus when equal or one is a >=4-char prefix of the other (suffixes). */
export function tokenInCorpus(tok: string, corpus: Set<string>, list: string[]): boolean {
  if (corpus.has(tok)) return true;
  if (tok.length < 4) return false;
  return list.some((c) => c.length >= 4 && (c.startsWith(tok) || tok.startsWith(c)));
}

/** Attribution markers (Turkish + English) accepted by gate G9. */
export const ATTRIBUTION_MARKERS = [
  "gore",
  "aciklad",
  "belirtt",
  "bildird",
  "aktard",
  "duyurd",
  "ifade et",
  "dedi",
  "iddia",
  "savundu",
  "kaydetti",
  "sundu",
  "haberine",
  "kaynakli",
  "according",
  "said",
  "reported",
  "stated",
];

export function hasAttribution(text: string): boolean {
  const f = ` ${foldTr(text)} `;
  return ATTRIBUTION_MARKERS.some((m) => f.includes(m));
}

/** Truncate to at most n words at a word boundary; adds an ellipsis when cut. */
export function truncateWords(text: string, n: number): string {
  const w = text.trim().split(/\s+/u);
  if (w.length <= n) return text.trim();
  return `${w
    .slice(0, n)
    .join(" ")
    .replace(/[,;:\-–—]+$/u, "")}…`;
}
