import { foldTr } from "@ada/shared";
import { splitSentences, truncateWords, wordCount } from "../ai/text";

/**
 * Spoken script of the "Günün Özeti" briefing (pure, no I/O). The API never makes audio: the client speaks
 * `sentences` with the device voice and uses `startMs`/`durationMs` (estimates at 1x) for the progress bar.
 */
export type SentenceKind = "intro" | "marker" | "headline" | "summary" | "source" | "outro";

export interface ScriptSentence {
  id: number;
  /** Index into the briefing items; -1 for intro/outro. */
  itemIndex: number;
  kind: SentenceKind;
  text: string;
  /** Estimated start / length in ms at speed 1x (divide by the playback rate on the client). */
  startMs: number;
  durationMs: number;
}

export interface ScriptChapter {
  itemIndex: number;
  startMs: number;
  endMs: number;
  /** First and last sentence id of the chapter (inclusive). */
  from: number;
  to: number;
}

export interface BriefingScript {
  /** BCP-47 tag the sentences are written in (story text is Turkish: KKTC sources). */
  lang: string;
  text: string;
  sentences: ScriptSentence[];
  chapters: ScriptChapter[];
  totalMs: number;
}

export interface ScriptItem {
  headline: string;
  summary: string;
  sourceNames: string[];
}

export interface ScriptInput {
  greeting: string;
  /** e.g. "Ada günün özeti, 5 Aralık 2026" */
  intro: string;
  items: ScriptItem[];
  outro: string;
  lang?: string;
}

/** Turkish TTS speaks roughly 2.6 words per second at 1x; commas and full stops add a short pause. */
const MS_PER_WORD = 380;
const COMMA_PAUSE = 140;
const STOP_PAUSE = 320;
const MIN_MS = 700;

export function estimateMs(text: string): number {
  const words = wordCount(text);
  const commas = (text.match(/[,;:]/gu) ?? []).length;
  const stops = (text.match(/[.!?…]/gu) ?? []).length;
  return Math.max(MIN_MS, Math.round(words * MS_PER_WORD + commas * COMMA_PAUSE + stops * STOP_PAUSE));
}

/** TTS-friendly text: no markup, spoken percentages and currency, no raw URLs. */
export function speakable(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gu, "")
    .replace(/[*_`“”"]/gu, "")
    .replace(/%\s?(\d[\d.,]*)/gu, "yüzde $1")
    .replace(/(\d[\d.,]*)\s?%/gu, "yüzde $1")
    .replace(/₺\s?(\d[\d.,]*)/gu, "$1 lira")
    .replace(/\s+/gu, " ")
    .trim();
}

const ORDINALS = ["Birinci", "İkinci", "Üçüncü", "Dördüncü", "Beşinci", "Altıncı", "Yedinci", "Sekizinci"];
export const ordinal = (i: number): string => `${ORDINALS[i] ?? `${i + 1}.`} haber.`;

const stripEnd = (s: string): string => s.replace(/[.!?…]+$/u, "").trim();
const endWithStop = (s: string): string => (/[.!?…]$/u.test(s) ? s : `${s}.`);

/** Joins source names the way Turkish speech does: "A", "A ve B", "A, B ve C". */
export function spokenSources(names: string[]): string {
  const n = names.filter(Boolean);
  if (n.length === 0) return "";
  if (n.length === 1) return n[0] as string;
  return `${n.slice(0, -1).join(", ")} ve ${n.at(-1)}`;
}

/** At most `count` sentences of `text` (after speakable()), at most `maxChars` characters in all. */
export function leadSentences(text: string, count = 2, maxChars = 260): string[] {
  const parts = splitSentences(speakable(text));
  const out: string[] = [];
  let len = 0;
  for (const p of parts) {
    if (out.length >= count) break;
    if (out.length > 0 && len + p.length > maxChars) break;
    out.push(out.length === 0 && p.length > maxChars ? truncateWords(p, 38) : p);
    len += p.length;
  }
  return out.map(endWithStop);
}

/** Two-sentence summary text for display (same sentences the voice reads). */
export function twoSentenceSummary(text: string): string {
  return leadSentences(text, 2).join(" ");
}

export function buildScript(input: ScriptInput): BriefingScript {
  const raw: Omit<ScriptSentence, "id" | "startMs" | "durationMs">[] = [];
  const push = (itemIndex: number, kind: SentenceKind, text: string) => {
    const t = speakable(text);
    if (t) raw.push({ itemIndex, kind, text: endWithStop(t) });
  };
  push(-1, "intro", `${stripEnd(input.greeting)}.`);
  push(-1, "intro", input.intro);
  input.items.forEach((it, i) => {
    push(i, "marker", ordinal(i));
    push(i, "headline", stripEnd(it.headline));
    for (const s of leadSentences(it.summary)) push(i, "summary", s);
    const src = spokenSources(it.sourceNames.slice(0, 3));
    if (src) push(i, "source", `Kaynak: ${src}.`);
  });
  push(-1, "outro", input.outro);

  let at = 0;
  const sentences: ScriptSentence[] = raw.map((r, id) => {
    const durationMs = estimateMs(r.text);
    const s = { ...r, id, startMs: at, durationMs };
    at += durationMs;
    return s;
  });
  const chapters: ScriptChapter[] = [];
  for (const s of sentences) {
    if (s.itemIndex < 0) continue;
    const last = chapters.at(-1);
    if (last && last.itemIndex === s.itemIndex) {
      last.endMs = s.startMs + s.durationMs;
      last.to = s.id;
    } else
      chapters.push({
        itemIndex: s.itemIndex,
        startMs: s.startMs,
        endMs: s.startMs + s.durationMs,
        from: s.id,
        to: s.id,
      });
  }
  return {
    lang: input.lang ?? "tr-TR",
    text: sentences.map((s) => s.text).join(" "),
    sentences,
    chapters,
    totalMs: at,
  };
}

/** True when two headlines are the same event (folded, ignoring punctuation): keeps the list free of repeats. */
export const sameHeadline = (a: string, b: string): boolean =>
  foldTr(a)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim() ===
  foldTr(b)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
