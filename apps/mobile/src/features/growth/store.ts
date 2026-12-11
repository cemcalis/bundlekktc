import {
  emptyGrowthState,
  type GrowthState,
  type GrowthSurface,
  type PromptId,
  type PromptTrigger,
  parseGrowthState,
  recordAccept,
  recordDismiss,
  recordDone,
  recordFollow,
  recordRead,
  recordSave,
  recordShown,
  recordVisit,
} from "@ada/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { track } from "@/data/analytics";

/**
 * Local-only growth state (docs/GROWTH.md): visits, reads, saves and per-prompt history live in AsyncStorage and never
 * leave the phone. Only a privacy-friendly analytics event (prompt id, variant, placement, surface) is sent.
 */
const KEY = "ada.f.growth";
let cache: GrowthState | null = null;
let sessionShown = false;

export async function loadGrowth(now = Date.now()): Promise<GrowthState> {
  if (cache) return cache;
  try {
    cache = parseGrowthState(await AsyncStorage.getItem(KEY), now);
  } catch {
    cache = emptyGrowthState(now);
  }
  return cache;
}
export async function updateGrowth(fn: (s: GrowthState) => GrowthState): Promise<GrowthState> {
  const next = fn(await loadGrowth());
  cache = next;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* storage full: lasts for this run */
  }
  return next;
}
export const resetGrowthForTests = () => {
  cache = null;
  sessionShown = false;
};
export const isSessionShown = () => sessionShown;
export const markSessionShown = () => {
  sessionShown = true;
};

// ---- value moments -> host ---------------------------------------------------------------------------------------
type Cb = (t: PromptTrigger) => void;
const listeners = new Set<Cb>();
type ValueMoment = Extract<PromptTrigger, "save" | "follow" | "push" | "districtAlerts" | "syncSaved">;

/** Save, follow and push opt-in call this; the host decides whether to invite. */
export function emitGrowth(trigger: ValueMoment): void {
  if (trigger === "save") void updateGrowth(recordSave);
  if (trigger === "follow") void updateGrowth(recordFollow);
  for (const l of listeners) l(trigger);
}
export function onGrowth(cb: Cb): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

// ---- story context (set by the reader) ----------------------------------------------------------------------------
export interface StoryContext {
  storyRef: string | null;
  hasTimeline: boolean;
  pastFirstScreen: boolean;
}
let story: StoryContext = { storyRef: null, hasTimeline: false, pastFirstScreen: false };
const storyListeners = new Set<() => void>();
export const getStoryContext = () => story;
export function setStoryContext(patch: Partial<StoryContext>): void {
  const next = { ...story, ...patch };
  if (
    next.storyRef === story.storyRef &&
    next.hasTimeline === story.hasTimeline &&
    next.pastFirstScreen === story.pastFirstScreen
  )
    return;
  story = next;
  for (const l of storyListeners) l();
}
export const onStoryContext = (cb: () => void) => {
  storyListeners.add(cb);
  return () => {
    storyListeners.delete(cb);
  };
};

// ---- lifecycle helpers ---------------------------------------------------------------------------------------------
export const noteVisit = () => updateGrowth((s) => recordVisit(s, Date.now()));
export const noteRead = () => updateGrowth(recordRead);

const SURFACE: Partial<Record<GrowthSurface, string>> = {
  home: "home",
  feed: "latest",
  story: "story",
  saved: "bookmarks",
  settings: "settings",
  search: "search",
  topic: "topic",
  digest: "digest",
  other: "home",
};
export function trackPrompt(
  name: "prompt_shown" | "prompt_accept" | "prompt_dismiss",
  p: { id: PromptId; variant: "A" | "B"; placement: string; surface: GrowthSurface },
): void {
  track(name, {
    id: p.id,
    variant: p.variant,
    placement: p.placement,
    surface: SURFACE[p.surface] ?? "home",
  });
}

export const shownPrompt = (id: PromptId) => updateGrowth((s) => recordShown(s, id, Date.now()));
export const acceptPrompt = (id: PromptId) => updateGrowth((s) => recordAccept(s, id, Date.now()));
export const dismissPrompt = (id: PromptId, never = false) =>
  updateGrowth((s) => recordDismiss(s, id, Date.now(), never));
export const donePrompt = (id: PromptId) => updateGrowth((s) => recordDone(s, id));
