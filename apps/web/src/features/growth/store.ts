"use client";

import {
  emptyGrowthState,
  type GrowthState,
  type GrowthSurface,
  type PromptDecision,
  type PromptId,
  type PromptTrigger,
  parseGrowthState,
  recordAccept,
  recordDismiss,
  recordShown,
} from "@ada/shared";
import { track } from "@/lib/analytics";

/**
 * Local-only growth state (docs/GROWTH.md): visits, reads, saves and per-prompt history live in localStorage and never
 * leave the device. The only thing that is sent is a privacy-friendly analytics event (prompt id, variant, placement,
 * surface; no ids of people, no text) through the existing /v1/events pipeline.
 */
const KEY = "ada-growth";
const EVENT = "ada-growth";
let mem: string | null = null;
let sessionShown = false;

export function loadGrowth(now = Date.now()): GrowthState {
  try {
    return parseGrowthState(localStorage.getItem(KEY) ?? mem, now);
  } catch {
    return parseGrowthState(mem, now);
  }
}
export function updateGrowth(fn: (s: GrowthState) => GrowthState, now = Date.now()): GrowthState {
  const next = fn(loadGrowth(now));
  const raw = JSON.stringify(next);
  mem = raw;
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    /* storage blocked: the state lasts for this tab */
  }
  return next;
}
export const resetGrowthForTests = () => {
  mem = null;
  sessionShown = false;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};

export const isSessionShown = () => sessionShown;

/** A stable per-install seed for the A/B variant (not the device token, not the analytics id). */
export function growthSeed(): string {
  const s = loadGrowth();
  return String(s.firstAt);
}

/** Value moments (save, follow, push opt-in...) call this; GrowthMount decides whether to invite. */
export function emitGrowth(
  trigger: Extract<PromptTrigger, "save" | "follow" | "push" | "districtAlerts" | "syncSaved">,
) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVENT, { detail: trigger }));
}
export function onGrowth(cb: (t: PromptTrigger) => void): () => void {
  const h = (e: Event) => cb((e as CustomEvent<PromptTrigger>).detail);
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

/** Analytics `surface` allow-list is fixed by the API contract. */
const ANALYTICS_SURFACE: Partial<Record<GrowthSurface, string>> = {
  home: "home",
  feed: "latest",
  story: "story",
  saved: "bookmarks",
  search: "search",
  topic: "topic",
  digest: "digest",
};

export function shownPrompt(d: PromptDecision, surface: GrowthSurface) {
  sessionShown = true;
  updateGrowth((s) => recordShown(s, d.id, Date.now()));
  track("prompt_shown", props(d, surface));
}
export function acceptPrompt(d: PromptDecision, surface: GrowthSurface) {
  updateGrowth((s) => recordAccept(s, d.id, Date.now()));
  track("prompt_accept", props(d, surface));
}
export function dismissPrompt(d: PromptDecision, surface: GrowthSurface, never = false) {
  updateGrowth((s) => recordDismiss(s, d.id, Date.now(), never));
  track("prompt_dismiss", { ...props(d, surface), on: never });
}
const props = (d: PromptDecision, surface: GrowthSurface) => ({
  id: d.id,
  variant: d.variant,
  placement: d.placement,
  surface: ANALYTICS_SURFACE[surface] ?? "other",
});

export { emptyGrowthState, type PromptId };
