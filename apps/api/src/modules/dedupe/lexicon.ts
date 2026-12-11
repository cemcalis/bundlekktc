import { foldTr } from "@ada/shared";

const SUFFIX = /['’‘`´ʼ].*$/u;
const CLEAN = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

const isCap = (w: string) => {
  const f = w[0] as string;
  return f === f.toLocaleUpperCase("tr-TR") && f !== f.toLocaleLowerCase("tr-TR");
};
const isAllCaps = (w: string) =>
  w.length > 1 && w === w.toLocaleUpperCase("tr-TR") && w !== w.toLocaleLowerCase("tr-TR");

/** Is a headline shouted ("BEŞİKTAŞ GALATASARAY MAÇI ERTELENDİ Mİ?")? Then capitalisation carries no entity signal. */
export function isShouted(title: string): boolean {
  const letters = title.replace(/[^\p{L}]/gu, "");
  if (letters.length < 8) return false;
  const upper = letters.replace(/[^\p{Lu}]/gu, "").length;
  return upper / letters.length >= 0.7;
}

/**
 * Corpus capitalisation lexicon: for every folded word, how often it appears capitalised in mid-sentence position
 * versus lower-case. Words that are (almost) always capitalised are proper nouns even when they open a headline or
 * when the headline is in capitals. Built from excerpts and titles of the clustering window.
 */
export class CapLexicon {
  private cap = new Map<string, number>();
  private low = new Map<string, number>();

  add(text: string): void {
    const words = text.split(/\s+/);
    let sentenceStart = true;
    for (const raw of words) {
      const base = raw.replace(SUFFIX, "").replace(CLEAN, "");
      if (base.length >= 3 && !isAllCaps(base)) {
        const key = foldTr(base);
        if (!sentenceStart) {
          if (isCap(base)) this.cap.set(key, (this.cap.get(key) ?? 0) + 1);
          else this.low.set(key, (this.low.get(key) ?? 0) + 1);
        } else if (!isCap(base)) this.low.set(key, (this.low.get(key) ?? 0) + 1);
      }
      sentenceStart = /[.!?:]$/.test(raw) || /^[-–—|]$/.test(raw);
    }
  }

  /** Probability-ish that `foldedWord` is a proper noun (0 unknown). */
  properness(foldedWord: string): number {
    const c = this.cap.get(foldedWord) ?? 0;
    const l = this.low.get(foldedWord) ?? 0;
    return c + l === 0 ? 0 : c / (c + l);
  }
  isProper(foldedWord: string, minSeen = 2): boolean {
    const c = this.cap.get(foldedWord) ?? 0;
    const l = this.low.get(foldedWord) ?? 0;
    return c >= 1 && c + l >= minSeen && c / (c + l) >= 0.7;
  }
}

export interface EntityOptions {
  lexicon?: CapLexicon;
  stem: (folded: string) => string;
  stop: (folded: string) => boolean;
}

/**
 * Entity stems of a headline. Mid-title capitalised words always count; the first word counts when it carries an
 * apostrophe suffix ("Girne'de") or the lexicon knows it as a proper noun; a shouted headline relies on the lexicon only.
 */
export function entityStems(title: string, o: EntityOptions): Set<string> {
  const out = new Set<string>();
  const shouted = isShouted(title);
  title.split(/\s+/).forEach((w, i) => {
    const hasSuffix = SUFFIX.test(w);
    const base = w.replace(SUFFIX, "").replace(CLEAN, "");
    if (base.length < 3) return;
    const folded = foldTr(base);
    const stem = o.stem(folded);
    if (o.stop(stem) || /^\d/.test(folded)) return;
    const known = o.lexicon?.isProper(folded) ?? false;
    if (shouted) {
      if (known) out.add(stem);
      return;
    }
    if (!isCap(base)) return;
    if (i > 0 || hasSuffix || known || isAllCaps(base)) out.add(stem);
  });
  return out;
}
