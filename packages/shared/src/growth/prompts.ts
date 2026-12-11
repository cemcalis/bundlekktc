/**
 * Growth prompts engine (owner: growth). Pure and platform-neutral: web (localStorage) and mobile (AsyncStorage) keep a
 * `GrowthState`, call the `record*` helpers on user events and ask `decidePrompt` where and whether to invite.
 *
 * Rules (docs/GROWTH.md): at most one prompt per session; a prompt that was dismissed comes back after 3, then 7, then
 * 21 days and is gone for good after five dismissals or one "never"; accepted prompts rest 30 days; 24 h between any two
 * prompts unless the user just did something valuable (save, follow, push opt-in); never on legal / 404 / admin /
 * onboarding / settings / full-screen reader screens; never over an article's first screen; in Kolay mode only as a calm bottom note.
 * Nothing here is a dark pattern: every prompt is dismissible, "never" is one tap, no countdowns, no guilt copy.
 */

export const PROMPT_IDS = ["widget", "install", "app", "account", "storyWidget"] as const;
export type PromptId = (typeof PROMPT_IDS)[number];
export type GrowthPlatform = "ios" | "android" | "web";
export type PromptPlacement = "card" | "banner" | "sheet" | "note";
export type PromptTrigger =
  | "visit"
  | "read"
  | "save"
  | "follow"
  | "push"
  | "districtAlerts"
  | "syncSaved"
  | "timeline"
  | "idle";
export type GrowthSurface =
  | "home"
  | "feed"
  | "story"
  | "saved"
  | "settings"
  | "search"
  | "topic"
  | "digest"
  | "other"
  | "legal"
  | "notfound"
  | "admin"
  | "onboarding"
  /** full-screen readers (Kısa, Okuyucu, games): never interrupted. */
  | "immersive";

export interface PromptEntry {
  shown: number;
  lastShownAt: number;
  dismissals: number;
  /** Do not show before this instant (ms). */
  snoozeUntil: number;
  never: boolean;
  accepted: number;
}
export interface GrowthState {
  v: 1;
  firstAt: number;
  visits: number;
  lastVisitAt: number;
  reads: number;
  saves: number;
  follows: number;
  lastPromptAt: number;
  entries: Partial<Record<PromptId, PromptEntry>>;
}

export interface PromptContext {
  platform: GrowthPlatform;
  surface: GrowthSurface;
  trigger: PromptTrigger;
  /** Kolay (easy) mode is on. */
  easy?: boolean;
  /** Already installed: PWA standalone on web; always false in the native app (use `native`). */
  standalone?: boolean;
  /** Running inside the native app. */
  native?: boolean;
  /** Web: `beforeinstallprompt` was captured (Android/desktop Chromium). */
  canInstall?: boolean;
  /** Web on iOS Safari (needs the Share -> Add to Home Screen guide). */
  iosSafari?: boolean;
  /** Web on a phone browser where the native app could be opened. */
  mobileBrowser?: boolean;
  signedIn?: boolean;
  /** Story surface: the story has a live timeline / updates feature. */
  storyHasTimeline?: boolean;
  /** Story surface: the reader scrolled past the first screen. */
  pastFirstScreen?: boolean;
  /** A prompt was already shown in this session (kept in memory by the caller). */
  sessionShown?: boolean;
  /** Stable id for the variant (device id or analytics id). */
  seed?: string;
}

export interface PromptDecision {
  id: PromptId;
  placement: PromptPlacement;
  variant: "A" | "B";
  trigger: PromptTrigger;
  /** web install only: native browser prompt, or a manual guide (iOS Safari, other). */
  method?: "prompt" | "guide";
}

const DAY = 86_400_000;
export const SESSION_GAP_MS = 30 * 60_000;
const GLOBAL_GAP_MS = DAY;
const BACKOFF_DAYS = [3, 7, 21] as const;
const ACCEPT_REST_DAYS = 30;
const MAX_DISMISSALS = 5;
const NEVER_SURFACES: GrowthSurface[] = ["legal", "notfound", "admin", "onboarding", "settings", "immersive"];
/** Triggers that follow an explicit user action: they may bypass the 24 h gap (never the session cap). */
const USER_ACTION: PromptTrigger[] = ["save", "follow", "push", "districtAlerts", "syncSaved"];

export const emptyGrowthState = (now: number): GrowthState => ({
  v: 1,
  firstAt: now,
  visits: 0,
  lastVisitAt: 0,
  reads: 0,
  saves: 0,
  follows: 0,
  lastPromptAt: 0,
  entries: {},
});

/** Defensive parse of a stored blob (any corruption yields a fresh state). */
export function parseGrowthState(raw: string | null | undefined, now: number): GrowthState {
  if (!raw) return emptyGrowthState(now);
  try {
    const s = JSON.parse(raw) as Partial<GrowthState>;
    if (s.v !== 1 || typeof s.visits !== "number") return emptyGrowthState(now);
    return { ...emptyGrowthState(now), ...s, entries: { ...s.entries } } as GrowthState;
  } catch {
    return emptyGrowthState(now);
  }
}

const entryOf = (s: GrowthState, id: PromptId): PromptEntry =>
  s.entries[id] ?? { shown: 0, lastShownAt: 0, dismissals: 0, snoozeUntil: 0, never: false, accepted: 0 };
const withEntry = (s: GrowthState, id: PromptId, e: PromptEntry): GrowthState => ({
  ...s,
  entries: { ...s.entries, [id]: e },
});

/** One visit per 30 quiet minutes. */
export function recordVisit(s: GrowthState, now: number): GrowthState {
  if (now - s.lastVisitAt < SESSION_GAP_MS) return s;
  return { ...s, visits: s.visits + 1, lastVisitAt: now };
}
export const recordRead = (s: GrowthState): GrowthState => ({ ...s, reads: s.reads + 1 });
export const recordSave = (s: GrowthState): GrowthState => ({ ...s, saves: s.saves + 1 });
export const recordFollow = (s: GrowthState): GrowthState => ({ ...s, follows: s.follows + 1 });

export function recordShown(s: GrowthState, id: PromptId, now: number): GrowthState {
  const e = entryOf(s, id);
  return { ...withEntry(s, id, { ...e, shown: e.shown + 1, lastShownAt: now }), lastPromptAt: now };
}
/** Dismissed (close button, swipe, backdrop). `never` is the "do not ask again" choice. */
export function recordDismiss(s: GrowthState, id: PromptId, now: number, never = false): GrowthState {
  const e = entryOf(s, id);
  const dismissals = e.dismissals + 1;
  const wait = BACKOFF_DAYS[Math.min(dismissals, BACKOFF_DAYS.length) - 1] as number;
  return withEntry(s, id, {
    ...e,
    dismissals,
    snoozeUntil: now + wait * DAY,
    never: never || dismissals >= MAX_DISMISSALS,
  });
}
/** The user took the action (opened the guide, installed, started sign-in): rest 30 days. */
export function recordAccept(s: GrowthState, id: PromptId, now: number): GrowthState {
  const e = entryOf(s, id);
  return withEntry(s, id, { ...e, accepted: e.accepted + 1, snoozeUntil: now + ACCEPT_REST_DAYS * DAY });
}
/** Reset a prompt for good (installed widget confirmed, account created). */
export function recordDone(s: GrowthState, id: PromptId): GrowthState {
  return withEntry(s, id, { ...entryOf(s, id), never: true });
}

/** Deterministic A/B variant from a stable id (FNV-1a). */
export function variantFor(seed: string | undefined): "A" | "B" {
  let h = 0x811c9dc5;
  for (const ch of seed ?? "") {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 2 === 0 ? "A" : "B";
}

function eligible(s: GrowthState, id: PromptId, ctx: PromptContext, now: number): boolean {
  const e = entryOf(s, id);
  if (e.never || now < e.snoozeUntil) return false;
  const warm = s.visits >= 2 || s.reads >= 3 || s.saves >= 1;
  switch (id) {
    case "widget":
      return !!ctx.native && ctx.platform !== "web" && warm;
    case "install":
      return (
        ctx.platform === "web" &&
        !ctx.native &&
        !ctx.standalone &&
        !!(ctx.canInstall || ctx.iosSafari) &&
        warm
      );
    case "app":
      return ctx.platform === "web" && !ctx.native && !ctx.standalone && !!ctx.mobileBrowser && s.visits >= 3;
    case "account":
      if (ctx.signedIn) return false;
      if (ctx.trigger === "syncSaved") return s.saves >= 2 && s.visits >= 2;
      return USER_ACTION.includes(ctx.trigger) || s.visits >= 3 || s.reads >= 6;
    case "storyWidget":
      return ctx.surface === "story" && !!ctx.native && !!ctx.storyHasTimeline && ctx.trigger !== "idle";
  }
}

/** Preferred order per trigger: the value the user just touched comes first. */
const ORDER: Record<PromptTrigger, PromptId[]> = {
  save: ["account", "widget", "install"],
  follow: ["account", "widget", "install"],
  districtAlerts: ["account", "widget", "install"],
  syncSaved: ["account"],
  push: ["widget", "install", "account"],
  timeline: ["storyWidget", "widget", "install"],
  read: ["widget", "install", "storyWidget", "account", "app"],
  visit: ["widget", "install", "account", "app"],
  idle: ["widget", "install", "account", "app"],
};

function placementFor(ctx: PromptContext, userAction: boolean): PromptPlacement | null {
  if (ctx.easy) return "note"; // calm, small, never a modal, wherever it appears
  if (ctx.surface === "story") {
    if (!ctx.pastFirstScreen) return userAction ? "note" : null; // never over the first screen
    return userAction ? "sheet" : "banner";
  }
  if (ctx.surface === "home" || ctx.surface === "feed" || ctx.surface === "topic" || ctx.surface === "digest")
    return userAction ? "sheet" : "card";
  return userAction ? "sheet" : "card";
}

export function decidePrompt(s: GrowthState, ctx: PromptContext, now: number): PromptDecision | null {
  if (ctx.sessionShown || NEVER_SURFACES.includes(ctx.surface)) return null;
  const userAction = USER_ACTION.includes(ctx.trigger);
  if (!userAction && now - s.lastPromptAt < GLOBAL_GAP_MS) return null;
  const placement = placementFor(ctx, userAction);
  if (!placement) return null;
  for (const id of ORDER[ctx.trigger]) {
    if (!eligible(s, id, ctx, now)) continue;
    // a prompt shown but ignored is not repeated within a day
    if (now - entryOf(s, id).lastShownAt < DAY) continue;
    const method = id === "install" ? (ctx.canInstall ? "prompt" : "guide") : undefined;
    return {
      id,
      placement,
      variant: variantFor(ctx.seed),
      trigger: ctx.trigger,
      ...(method ? { method } : {}),
    };
  }
  return null;
}
