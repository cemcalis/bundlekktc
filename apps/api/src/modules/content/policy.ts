import {
  type EffectiveSourcePolicy,
  effectiveSourcePolicy,
  LIMITS,
  type SensitiveClass,
  type SourceConfig,
} from "@ada/shared";
import type { stories } from "../../db/schema";

export type StoryRow = typeof stories.$inferSelect;

/** Hard-clamp text to `max` characters at a word boundary, adding an ellipsis when cut. */
function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const slice = text.slice(0, max - 1);
  const lastSpace = slice.lastIndexOf(" ");
  const base = lastSpace > max * 0.5 ? slice.slice(0, lastSpace) : slice;
  return `${base.replace(/[\s,;:.\-–—]+$/u, "")}…`;
}

/**
 * Excerpt clamp (CONTENT-POLICY section 3): empty when the source forbids snippets, otherwise at most
 * min(300, maxSnippet) characters; `display` uses the 180-character display cap.
 */
export function clampExcerpt(text: string, p: EffectiveSourcePolicy, display = false): string {
  if (!p.excerptAllowed) return "";
  const clean = text.replace(/\s+/gu, " ").trim();
  const max = display ? Math.min(LIMITS.excerptDisplay, p.excerptMax) : p.excerptMax;
  return max <= 0 ? "" : cutAtWord(clean, max);
}

export function canUseImage(p: EffectiveSourcePolicy, kind: "feed" | "og" | "social"): boolean {
  if (kind === "feed") return p.imageProxyAllowed;
  if (kind === "og") return p.ogImageAllowed;
  return p.socialImagesAllowed;
}

/**
 * Topic gate table (CONTENT-POLICY section 6, column "AI text"). Classes where the AI never writes;
 * `security` and `disaster` are conditional (see `sensitiveAiVerdict`); `election` is handled by the
 * election gate.
 */
export const AI_EXTRACTIVE_ONLY_CLASSES: readonly SensitiveClass[] = [
  "graphic",
  "sexual",
  "minor",
  "self-harm",
  "obituary",
  "crime-private",
  "crime-public",
  "health",
  "identity",
];

export interface SensitiveContext {
  now: number;
  firstPublishedAt: string;
  sourceCount: number;
}

/** `ok:false` means "no AI text (extractive only)". */
export function sensitiveAiVerdict(
  cls: SensitiveClass | null,
  ctx: SensitiveContext,
): { ok: boolean; reason: string | null } {
  if (!cls || cls === "election") return { ok: true, reason: null };
  if (AI_EXTRACTIVE_ONLY_CLASSES.includes(cls)) return { ok: false, reason: `class:${cls}` };
  if (cls === "security") {
    const ageMin = (ctx.now - Date.parse(ctx.firstPublishedAt)) / 60_000;
    if (!(ageMin >= 60)) return { ok: false, reason: "class:security:first-60-minutes" };
  }
  if (cls === "disaster" && ctx.sourceCount < 2) return { ok: false, reason: "class:disaster:single-source" };
  return { ok: true, reason: null };
}

export interface AutopostSubject {
  story: Pick<StoryRow, "state" | "sensitiveClass" | "electionPolitical" | "aiBlocked" | "lastPublishedAt">;
  sources: SourceConfig[];
  electionMode: boolean;
  now?: Date;
}

/** Autopost (social/push) gate, CONTENT-POLICY section 10 list of "never". */
export function canAutopost(s: AutopostSubject): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  const now = (s.now ?? new Date()).getTime();
  if (s.story.state !== "visible") reasons.push("not-visible");
  if (s.story.sensitiveClass) reasons.push(`sensitive:${s.story.sensitiveClass}`);
  if (s.story.electionPolitical) reasons.push("election-political");
  if (s.electionMode && s.story.sensitiveClass === "election") reasons.push("election-mode");
  if (s.story.aiBlocked) reasons.push("flagged");
  if (s.sources.length === 0) reasons.push("no-sources");
  for (const src of s.sources) {
    const p = effectiveSourcePolicy(src);
    if (!p.socialAllowed) reasons.push(`source-not-social:${src.id}`);
  }
  const ageH = (now - Date.parse(s.story.lastPublishedAt)) / 3_600_000;
  if (ageH > LIMITS.breakingMaxAgeHours) reasons.push("older-than-12h");
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}

export interface AiSubject {
  story?: Pick<
    StoryRow,
    "sensitiveClass" | "electionPolitical" | "aiBlocked" | "sourceCount" | "firstPublishedAt"
  >;
  sources: SourceConfig[];
  electionMode: boolean;
  now?: Date;
}

/** Quick pre-check for callers (feed, admin): may any AI text exist for this subject? */
export function aiAllowed(s: AiSubject): { ok: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (!s.sources.some((src) => effectiveSourcePolicy(src).aiAllowed)) reasons.push("source_policy");
  if (s.story) {
    const v = sensitiveAiVerdict(s.story.sensitiveClass as SensitiveClass | null, {
      now: (s.now ?? new Date()).getTime(),
      firstPublishedAt: s.story.firstPublishedAt,
      sourceCount: s.story.sourceCount,
    });
    if (!v.ok) reasons.push("sensitive");
    if (s.electionMode && (s.story.electionPolitical || s.story.sensitiveClass === "election"))
      reasons.push("election");
    if (s.story.aiBlocked) reasons.push("ai_blocked");
  }
  return { ok: reasons.length === 0, reasons };
}
