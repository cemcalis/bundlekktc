/**
 * Günün Özeti player state machine. Pure (no React, no speech engine) so it is unit-tested; the platform
 * driver (expo-speech on mobile, Web Speech API on web) only reacts to state changes. This file is an identical
 * copy of apps/mobile/src/features/briefing/machine.ts (apps cannot share it): change both together.
 */
export interface Sentence {
  id: number;
  /** -1 for intro / outro. */
  itemIndex: number;
  kind: "intro" | "marker" | "headline" | "summary" | "source" | "outro";
  text: string;
  startMs: number;
  durationMs: number;
}
export interface Chapter {
  itemIndex: number;
  startMs: number;
  endMs: number;
  from: number;
  to: number;
}
export interface Track {
  sentences: Sentence[];
  chapters: Chapter[];
  totalMs: number;
}

export type Status = "idle" | "playing" | "paused" | "ended";
export const RATES = [0.75, 1, 1.25, 1.5, 2] as const;
export type Rate = (typeof RATES)[number];

export interface PlayerState {
  status: Status;
  /** Index of the current (or next to be spoken) sentence. */
  index: number;
  rate: number;
}
export const INITIAL: PlayerState = { status: "idle", index: 0, rate: 1 };

export type Action =
  | { type: "play" }
  | { type: "pause" }
  | { type: "toggle" }
  | { type: "stop" }
  | { type: "sentenceDone" }
  | { type: "nextChapter" }
  | { type: "prevChapter" }
  | { type: "seek"; index: number }
  | { type: "seekChapter"; chapter: number }
  | { type: "rate"; rate: number }
  | { type: "cycleRate" };

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const last = (t: Track) => Math.max(0, t.sentences.length - 1);

/** Chapter index containing sentence `index`, or -1 for the intro (before) and the outro (after). */
export function chapterAt(t: Track, index: number): number {
  return t.chapters.findIndex((c) => index >= c.from && index <= c.to);
}

/** Sentence indexes that "next / previous story" jump to: each chapter start plus the outro. */
function anchors(t: Track): number[] {
  const a = t.chapters.map((c) => c.from);
  const lastChapter = t.chapters.at(-1);
  if (lastChapter && lastChapter.to < last(t)) a.push(lastChapter.to + 1);
  return a;
}

export function nextRate(rate: number): Rate {
  const i = (RATES as readonly number[]).indexOf(rate);
  return RATES[(i + 1) % RATES.length] ?? 1;
}

export function reduce(t: Track, s: PlayerState, a: Action): PlayerState {
  if (t.sentences.length === 0) return INITIAL;
  switch (a.type) {
    case "play":
      return { ...s, status: "playing", index: s.status === "ended" ? 0 : clamp(s.index, 0, last(t)) };
    case "pause":
      return s.status === "playing" ? { ...s, status: "paused" } : s;
    case "toggle":
      return reduce(t, s, { type: s.status === "playing" ? "pause" : "play" });
    case "stop":
      return { ...s, status: "idle", index: 0 };
    case "sentenceDone": {
      if (s.status !== "playing") return s;
      if (s.index >= last(t)) return { ...s, status: "ended", index: last(t) };
      return { ...s, index: s.index + 1 };
    }
    case "nextChapter": {
      const next = anchors(t).find((i) => i > s.index);
      if (next === undefined) return { ...s, status: "ended", index: last(t) };
      return { ...s, status: s.status === "ended" ? "paused" : s.status, index: next };
    }
    case "prevChapter": {
      const c = chapterAt(t, s.index);
      const aList = anchors(t);
      // Past the start of a story: restart it. Right at the start: go to the one before (or the intro).
      const here = c >= 0 ? (t.chapters[c]?.from ?? 0) : (aList.filter((i) => i <= s.index).at(-1) ?? 0);
      const target = s.index - here > 1 ? here : (aList.filter((i) => i < here).at(-1) ?? 0);
      return { ...s, status: s.status === "ended" ? "paused" : s.status, index: target };
    }
    case "seek":
      return {
        ...s,
        index: clamp(Math.round(a.index), 0, last(t)),
        status: s.status === "ended" ? "paused" : s.status,
      };
    case "seekChapter": {
      const c = t.chapters[a.chapter];
      if (!c) return s;
      return { ...s, index: c.from, status: s.status === "ended" ? "paused" : s.status };
    }
    case "rate":
      return (RATES as readonly number[]).includes(a.rate) ? { ...s, rate: a.rate } : s;
    case "cycleRate":
      return { ...s, rate: nextRate(s.rate) };
  }
}

/** Estimated elapsed ms of the track (at 1x) given the fraction already spoken of the current sentence. */
export function elapsedMs(t: Track, s: PlayerState, within = 0): number {
  if (s.status === "ended") return t.totalMs;
  const cur = t.sentences[clamp(s.index, 0, last(t))];
  if (!cur) return 0;
  return Math.round(cur.startMs + cur.durationMs * clamp(within, 0, 1));
}

/** Milliseconds of wall-clock time at the current speed. */
export const atRate = (ms: number, rate: number): number => Math.round(ms / (rate > 0 ? rate : 1));

/** Fill (0..1) of each story's segment in the progress bar. */
export function chapterFills(t: Track, s: PlayerState, within = 0): number[] {
  const at = elapsedMs(t, s, within);
  return t.chapters.map((c) => clamp((at - c.startMs) / Math.max(1, c.endMs - c.startMs), 0, 1));
}

/** "1:05" / "12:30". */
export function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

/** Sentence texts the voice should speak for a "chunk" (one sentence; kept as a function for the drivers). */
export const textAt = (t: Track, index: number): string => t.sentences[clamp(index, 0, last(t))]?.text ?? "";
