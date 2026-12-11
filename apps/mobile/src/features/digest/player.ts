import type { Digest } from "@ada/shared";
import * as Speech from "expo-speech";
import { useSyncExternalStore } from "react";
import { track } from "@/data";
import { FKEYS } from "@/features/common/keys";
import { readJson, writeJson } from "@/lib/storage";

export type PlayerStatus = "idle" | "playing" | "paused";
export const SPEEDS = [0.75, 1, 1.25, 1.5] as const;
export type SleepMode = number | "end" | null;

export interface PlayerState {
  status: PlayerStatus;
  digest: Digest | null;
  segments: string[];
  index: number;
  rate: number;
  sleep: SleepMode;
  /** epoch ms when a minute-based sleep timer fires. */
  sleepAt: number | null;
  voiceMissing: boolean;
}

let state: PlayerState = {
  status: "idle",
  digest: null,
  segments: [],
  index: 0,
  rate: 1,
  sleep: null,
  sleepAt: null,
  voiceMissing: false,
};
const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};
const set = (p: Partial<PlayerState>) => {
  state = { ...state, ...p };
  emit();
};

let token = 0;
let sleepTimer: ReturnType<typeof setTimeout> | null = null;
let voiceId: string | undefined;
let voiceLang = "";

export const getPlayerState = () => state;
export function usePlayer(): PlayerState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

/** Lines to read: the API gives one spoken `line` per story (never publisher text). */
export function segmentsOf(d: Digest): string[] {
  const lines = d.items.map((i) => (i.line || i.headline).trim()).filter(Boolean);
  if (lines.length > 0) return lines;
  return d.script
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

async function pickVoice(locale: string): Promise<void> {
  if (voiceLang === locale) return;
  voiceLang = locale;
  voiceId = undefined;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    const matches = voices.filter((v) =>
      v.language.toLowerCase().startsWith(locale.toLowerCase().slice(0, 2)),
    );
    const best = matches.find((v) => String(v.quality).toLowerCase().includes("enhanced")) ?? matches[0];
    voiceId = best?.identifier;
    set({ voiceMissing: matches.length === 0 && voices.length > 0 });
  } catch {
    set({ voiceMissing: false });
  }
}

const langTag = (l: string) => (l === "tr" ? "tr-TR" : l === "en" ? "en-US" : l);

function speakCurrent() {
  const my = ++token;
  const text = state.segments[state.index];
  if (!text) return finish();
  Speech.stop().finally(() => {
    if (my !== token) return;
    Speech.speak(text, {
      language: langTag(state.digest?.locale ?? "tr"),
      voice: voiceId,
      rate: state.rate,
      pitch: 1,
      onDone: () => {
        if (my !== token) return;
        if (state.index + 1 >= state.segments.length) return finish();
        set({ index: state.index + 1 });
        persistPosition();
        speakCurrent();
      },
      onError: () => {
        if (my === token) set({ status: "paused" });
      },
    });
  });
}

function finish() {
  token++;
  clearSleep();
  set({ status: "idle", index: 0, sleep: null, sleepAt: null });
  void writeJson(FKEYS.digestPos, null);
}

function persistPosition() {
  if (state.digest) void writeJson(FKEYS.digestPos, { id: state.digest.id, index: state.index });
}

export async function loadDigest(d: Digest): Promise<void> {
  if (state.digest?.id === d.id) return;
  const [rate, pos] = await Promise.all([
    readJson<number>(FKEYS.digestSpeed, 1),
    readJson<{ id: string; index: number } | null>(FKEYS.digestPos, null),
  ]);
  const segments = segmentsOf(d);
  set({
    digest: d,
    segments,
    index: pos && pos.id === d.id ? Math.min(pos.index, Math.max(0, segments.length - 1)) : 0,
    rate: SPEEDS.includes(rate as never) ? rate : 1,
    status: "idle",
  });
}

export async function play(): Promise<void> {
  if (!state.digest) return;
  await pickVoice(state.digest.locale);
  if (state.status === "idle") track("digest_play", { id: state.digest.id, edition: state.digest.edition });
  set({ status: "playing" });
  speakCurrent();
}

export function pause(): void {
  token++;
  void Speech.stop();
  set({ status: "paused" });
}

export const toggle = () => (state.status === "playing" ? pause() : void play());

export function seek(delta: number): void {
  const next = Math.min(state.segments.length - 1, Math.max(0, state.index + delta));
  set({ index: next });
  persistPosition();
  if (state.status === "playing") speakCurrent();
}

export function jumpTo(i: number): void {
  set({ index: Math.min(state.segments.length - 1, Math.max(0, i)) });
  persistPosition();
  if (state.status === "playing") speakCurrent();
}

export function setRate(rate: number): void {
  set({ rate });
  void writeJson(FKEYS.digestSpeed, rate);
  if (state.status === "playing") speakCurrent();
}

function clearSleep() {
  if (sleepTimer) clearTimeout(sleepTimer);
  sleepTimer = null;
}

export function setSleep(mode: SleepMode): void {
  clearSleep();
  if (typeof mode === "number") {
    const at = Date.now() + mode * 60_000;
    sleepTimer = setTimeout(() => {
      pause();
      set({ sleep: null, sleepAt: null });
    }, mode * 60_000);
    set({ sleep: mode, sleepAt: at });
  } else set({ sleep: mode, sleepAt: null });
}

export function stopPlayer(): void {
  token++;
  clearSleep();
  void Speech.stop();
  set({ status: "idle", sleep: null, sleepAt: null });
}
