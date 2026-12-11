import * as Speech from "expo-speech";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { track } from "@/data";
import { stopPlayer as stopDigestPlayer } from "@/features/digest/player";
import { readJson, writeJson } from "@/lib/storage";
import { type Action, INITIAL, type PlayerState, RATES, reduce, type Track, textAt } from "./machine";
import type { Briefing } from "./types";

const RATE_KEY = "ada.f.briefing.rate";
const VOICE_KEY = "ada.f.briefing.voice";

export interface Voice {
  id: string;
  name: string;
}
export interface BriefingPlayer extends PlayerState {
  briefingId: string | null;
  track: Track | null;
  lang: string;
  voices: Voice[];
  voiceId: string | null;
  /** The device has no voice for the script language (text stays readable). */
  noVoice: boolean;
  /** Speech engine not usable at all. */
  unavailable: boolean;
  /** Date.now() when the current sentence started (for the in-sentence progress). */
  sentenceAt: number;
}

let st: BriefingPlayer = {
  ...INITIAL,
  briefingId: null,
  track: null,
  lang: "tr-TR",
  voices: [],
  voiceId: null,
  noVoice: false,
  unavailable: false,
  sentenceAt: 0,
};
const listeners = new Set<() => void>();
const set = (p: Partial<BriefingPlayer>) => {
  st = { ...st, ...p };
  for (const l of listeners) l();
};
export const getBriefingPlayer = () => st;
export function useBriefingPlayer(): BriefingPlayer {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => st,
    () => st,
  );
}

let token = 0;
let started = false;

const core = (): PlayerState => ({ status: st.status, index: st.index, rate: st.rate });

/** Apply a machine action, then make the speech engine follow the state change. */
export function dispatch(a: Action): void {
  if (!st.track) return;
  const prev = core();
  const next = reduce(st.track, prev, a);
  if (next === prev) return;
  set({ ...next, sentenceAt: Date.now() });
  const wasPlaying = prev.status === "playing";
  const isPlaying = next.status === "playing";
  if (isPlaying && (!wasPlaying || prev.index !== next.index || prev.rate !== next.rate)) speak();
  else if (!isPlaying && wasPlaying) {
    token++;
    void Speech.stop();
  }
  if (a.type === "play" && !wasPlaying && prev.status === "idle")
    track("digest_play", { id: st.briefingId, edition: "briefing" });
}

function speak(): void {
  const my = ++token;
  const tr = st.track;
  if (!tr) return;
  const text = textAt(tr, st.index);
  Speech.stop()
    .catch(() => undefined)
    .finally(() => {
      if (my !== token) return;
      Speech.speak(text, {
        language: st.lang,
        voice: st.voiceId ?? undefined,
        rate: st.rate,
        pitch: 1,
        onDone: () => {
          if (my === token) dispatch({ type: "sentenceDone" });
        },
        onError: () => {
          if (my === token) dispatch({ type: "pause" });
        },
      });
    });
}

async function pickVoices(lang: string): Promise<void> {
  try {
    const all = await Speech.getAvailableVoicesAsync();
    const base = lang.slice(0, 2).toLowerCase();
    const mine = all
      .filter((v) => v.language.toLowerCase().startsWith(base))
      .sort((a, b) => quality(b.quality) - quality(a.quality));
    const saved = await readJson<string | null>(VOICE_KEY, null);
    const chosen = mine.find((v) => v.identifier === saved) ?? mine[0];
    set({
      voices: mine.slice(0, 6).map((v) => ({ id: v.identifier, name: v.name })),
      voiceId: chosen?.identifier ?? null,
      noVoice: mine.length === 0 && all.length > 0,
      unavailable: false,
    });
  } catch {
    set({ voices: [], voiceId: null, noVoice: false, unavailable: true });
  }
}
const quality = (q: unknown): number => {
  const s = String(q).toLowerCase();
  return s.includes("premium") ? 3 : s.includes("enhanced") ? 2 : 1;
};

function install(): void {
  if (started) return;
  started = true;
  // Leaving the app pauses (position kept): the speech engine is not a background audio session.
  AppState.addEventListener("change", (s) => {
    if (s !== "active") dispatch({ type: "pause" });
  });
  void readJson<number>(RATE_KEY, 1).then((r) => {
    if ((RATES as readonly number[]).includes(r)) set({ rate: r });
  });
}

/** Load a briefing into the player (a new id resets the position). Stops the digest player first. */
export function loadBriefing(b: Briefing): void {
  install();
  if (st.briefingId === b.id) return;
  token++;
  void Speech.stop();
  set({
    briefingId: b.id,
    track: { sentences: b.script.sentences, chapters: b.script.chapters, totalMs: b.script.totalMs },
    lang: b.script.lang,
    status: "idle",
    index: 0,
    sentenceAt: 0,
  });
  void pickVoices(b.script.lang);
}

export function play(): void {
  stopDigestPlayer();
  dispatch({ type: "play" });
}
export const pause = () => dispatch({ type: "pause" });
export function toggle(): void {
  if (st.status === "playing") pause();
  else play();
}
export const stop = () => dispatch({ type: "stop" });
export const nextStory = () => dispatch({ type: "nextChapter" });
export const prevStory = () => dispatch({ type: "prevChapter" });
export const goToStory = (chapter: number) => dispatch({ type: "seekChapter", chapter });
export function cycleRate(): void {
  dispatch({ type: "cycleRate" });
  void writeJson(RATE_KEY, st.rate);
}
export function cycleVoice(): void {
  if (st.voices.length < 2) return;
  const i = st.voices.findIndex((v) => v.id === st.voiceId);
  const next = st.voices[(i + 1) % st.voices.length];
  if (!next) return;
  set({ voiceId: next.id });
  void writeJson(VOICE_KEY, next.id);
  if (st.status === "playing") speak();
}
/** Hard stop used when the sheet / screen is left. */
export function stopAndReset(): void {
  token++;
  void Speech.stop();
  if (st.track) set({ status: "idle", index: 0 });
}
