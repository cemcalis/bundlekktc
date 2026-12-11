import { CATEGORY_SLUGS } from "@ada/shared";
import { z } from "zod";
import { deleteSetting, getSetting, setSetting } from "../admin/settings";
import type { Deps } from "../content/types";

/**
 * Auto-push rules: everything the owner shapes from Push Studio. Stored as one JSON document in
 * `settings['push.rules']`; the kill switch lives in `settings['push.paused']` so it can be flipped atomically
 * without rewriting the rules. Defaults are conservative (the legal gates of CONTENT-POLICY always apply on top).
 */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const slugList = z.array(z.string().min(1).max(64)).max(200);
const kw = z.array(z.string().min(2).max(40)).max(60);

export const DEFAULT_KEYWORDS = [
  "deprem",
  "yangin",
  "patlama",
  "silahli saldiri",
  "tahliye",
  "sel baskini",
  "elektrik kesintisi",
  "hayatini kaybetti",
  "olu ",
  "sinir kapisi",
  "uyari",
  "ada genelinde",
] as const;

export const PushRulesSchema = z.object({
  /** Master switch for automatic pushes (manual sends stay possible). */
  autoEnabled: z.boolean().default(true),
  breaking: z
    .object({
      enabled: z.boolean().default(true),
      /** Distinct sources reporting the story within `windowMin` minutes. */
      minSources: z.number().int().min(1).max(10).default(3),
      windowMin: z.number().int().min(5).max(180).default(30),
      /** Sum of source weights inside the window (0.1..1 per source). */
      minWeightSum: z.number().min(0).max(10).default(1.8),
      /** An agency/official source at or above this weight makes `minSourcesAuthority` enough. */
      authorityWeight: z.number().min(0.1).max(1).default(0.85),
      minSourcesAuthority: z.number().int().min(1).max(5).default(2),
      /** Velocity: this many sources inside `velocityWindowMin` minutes is breaking on its own. */
      velocitySources: z.number().int().min(2).max(20).default(4),
      velocityWindowMin: z.number().int().min(2).max(60).default(10),
      /** Folded keywords (no diacritics); one hit lowers the requirement to `keywordMinSources`. */
      keywords: kw.default([...DEFAULT_KEYWORDS]),
      keywordMinSources: z.number().int().min(1).max(5).default(2),
      /** Also trust the rank module's `is_breaking` flag. */
      useRankFlag: z.boolean().default(true),
      /** Regions a breaking push may come from ("kktc" first: the product's home turf). */
      regions: z.array(z.enum(["kktc", "tr", "world"])).default(["kktc", "tr"]),
      /** Stories older than this are never pushed (hours, capped by LIMITS.breakingMaxAgeHours). */
      maxAgeHours: z.number().min(0.25).max(12).default(3),
    })
    .prefault({}),
  important: z
    .object({
      enabled: z.boolean().default(true),
      minSources: z.number().int().min(2).max(10).default(3),
      minHeat: z.number().min(0).max(100).default(35),
      maxPerDay: z.number().int().min(0).max(20).default(4),
    })
    .prefault({}),
  /** Allow lists per category: a category set to false never triggers an automatic push. */
  categories: z
    .record(z.string(), z.boolean())
    .default(Object.fromEntries(CATEGORY_SLUGS.map((c) => [c, c !== "magazin"]))),
  sources: z
    .object({
      /** Never trigger a push (source ids). */
      deny: slugList.default([]),
      /** When not empty, ONLY these sources may trigger a push. */
      allowOnly: slugList.default([]),
    })
    .prefault({}),
  topics: z
    .object({
      deny: slugList.default([]),
      allowOnly: slugList.default([]),
    })
    .prefault({}),
  limits: z
    .object({
      /** Auto stories pushed per rolling hour / per KKTC day (all tiers, whole audience). */
      maxPerHour: z.number().int().min(1).max(30).default(4),
      maxPerDay: z.number().int().min(1).max(100).default(12),
      /** Minimum minutes between two pushes to the same device (inbox still receives everything). */
      minGapMin: z.number().int().min(0).max(240).default(10),
    })
    .prefault({}),
  quietHours: z
    .object({
      /** Server-side window (KKTC time) where AUTO pushes of the non-breaking tiers wait for the inbox. */
      enabled: z.boolean().default(false),
      from: hhmm.default("23:00"),
      to: hhmm.default("07:00"),
      /** Breaking pushes ignore the server window (the user's own quiet hours always win). */
      breakingBypass: z.boolean().default(true),
    })
    .prefault({}),
  /** Calm rewrite of the notification body (drops shouting, emoji, "!!!"; never changes facts). */
  calmRewrite: z.boolean().default(true),
  /** What election mode does to AUTO pushes: legal gates always apply; this is the owner's extra caution. */
  electionMode: z.enum(["normal", "official-only", "pause-auto"]).default("normal"),
  approval: z
    .object({
      /** Breaking pushes wait for a human: auto-sent after `autoSendSec` unless rejected. */
      enabled: z.boolean().default(false),
      autoSendSec: z.number().int().min(10).max(900).default(90),
    })
    .prefault({}),
});
export type PushRules = z.infer<typeof PushRulesSchema>;

export const RULES_KEY = "push.rules";
export const PAUSE_KEY = "push.paused";

export interface PauseState {
  paused: boolean;
  reason: string | null;
  by: string | null;
  at: string | null;
}

export function defaultRules(): PushRules {
  return PushRulesSchema.parse({});
}

/** Current rules: stored JSON validated through the schema (unknown/invalid parts fall back to defaults). */
export function getRules(deps: Pick<Deps, "db">): PushRules {
  const raw = getSetting<unknown>(deps, RULES_KEY, null);
  if (!raw || typeof raw !== "object") return defaultRules();
  const r = PushRulesSchema.safeParse(raw);
  return r.success ? r.data : defaultRules();
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** Recursive merge where arrays and scalars replace and plain objects merge. */
export function mergeDeep<T>(base: T, patch: unknown): T {
  if (!isObj(base) || !isObj(patch)) return (patch === undefined ? base : patch) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    out[k] = isObj(v) && isObj(out[k]) ? mergeDeep(out[k], v) : v;
  }
  return out as T;
}

/** Validates `current <- patch` and stores it; throws a ZodError on invalid input. */
export function updateRules(deps: Pick<Deps, "db" | "clock">, patch: unknown): PushRules {
  const next = PushRulesSchema.parse(mergeDeep(getRules(deps), patch));
  setSetting(deps, RULES_KEY, next);
  return next;
}

export function resetRules(deps: Pick<Deps, "db">): PushRules {
  deleteSetting(deps, RULES_KEY);
  return defaultRules();
}

export function getPause(deps: Pick<Deps, "db">): PauseState {
  const v = getSetting<Partial<PauseState> | null>(deps, PAUSE_KEY, null);
  return {
    paused: v?.paused === true,
    reason: v?.reason ?? null,
    by: v?.by ?? null,
    at: v?.at ?? null,
  };
}

export function setPause(
  deps: Pick<Deps, "db" | "clock">,
  paused: boolean,
  by: string,
  reason: string | null,
): PauseState {
  const st: PauseState = {
    paused,
    reason: paused ? reason : null,
    by,
    at: new Date(deps.clock.now()).toISOString(),
  };
  setSetting(deps, PAUSE_KEY, st);
  return st;
}

/** True when the kill switch is on: NOTHING leaves the building (auto, scheduled, manual, digest). */
export const isPaused = (deps: Pick<Deps, "db">): boolean => getPause(deps).paused;
