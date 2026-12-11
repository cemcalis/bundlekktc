/**
 * "Kolay mod" (senior mode) maths. Pure: no React, no storage, so it is unit-tested on its own
 * (test/senior.test.ts) and shared by the theme provider, AppText, the tab bar and the settings screen.
 *
 * Rules (docs/ACCESSIBILITY.md): text 1.25x / 1.5x / 1.75x on top of the OS font scale but never more
 * than 2.2x the design size in total (so the layout survives 200 % Dynamic Type), body text AAA
 * (7:1) in the high-contrast palette, tap targets at least 56 pt, no motion, one column.
 */
import { palette, type ThemeName } from "@ada/tokens";
import { contrast } from "./glass-math";

export const SENIOR_SCALES = [1.25, 1.5, 1.75] as const;
export type SeniorScale = (typeof SENIOR_SCALES)[number];

/** Smallest tap target in Kolay mod (the base design system uses 44 pt). */
export const SENIOR_MIN_TAP = 56;
/** Hard ceiling for design size x in-app scale x OS font scale (200 % Dynamic Type must not break layout). */
export const SENIOR_MAX_TOTAL_SCALE = 2.2;
/** AAA for body text. */
export const AAA = 7;

export interface SeniorPrefs {
  enabled: boolean;
  scale: SeniorScale;
  /** AAA high-contrast palette (on by default in Kolay mod). */
  highContrast: boolean;
  /** Show the big "Dinle" read-aloud button on stories. */
  readAloud: boolean;
}

export const DEFAULT_SENIOR: SeniorPrefs = {
  enabled: false,
  scale: 1.25,
  highContrast: true,
  readAloud: true,
};

/** Coerce anything read from storage into a valid `SeniorPrefs` (never throws). */
export function normalizeSenior(raw: unknown): SeniorPrefs {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SENIOR };
  const r = raw as Record<string, unknown>;
  const scale = SENIOR_SCALES.find((s) => s === r.scale) ?? DEFAULT_SENIOR.scale;
  return {
    enabled: r.enabled === true,
    scale,
    highContrast: typeof r.highContrast === "boolean" ? r.highContrast : DEFAULT_SENIOR.highContrast,
    readAloud: typeof r.readAloud === "boolean" ? r.readAloud : DEFAULT_SENIOR.readAloud,
  };
}

/** In-app text multiplier. 1 when Kolay mod is off (the normal 0.92-1.25 size preference applies then). */
export function seniorTextScale(p: SeniorPrefs): number {
  return p.enabled ? p.scale : 1;
}

/**
 * `maxFontSizeMultiplier` for RN `Text`: the OS font scale is applied on top of `fontSize`
 * (already multiplied by the in-app scale), so cap it such that scale x OS never exceeds the ceiling.
 * 1.25 -> 1.76, 1.5 -> 1.47, 1.75 -> 1.26. Never below 1.
 */
export function seniorFontCap(p: SeniorPrefs): number {
  const s = seniorTextScale(p);
  return Math.max(1, Math.round((SENIOR_MAX_TOTAL_SCALE / s) * 100) / 100);
}

/** Effective on-screen scale for a given OS font scale (what the user actually sees). */
export function seniorEffectiveScale(p: SeniorPrefs, osFontScale: number): number {
  const s = seniorTextScale(p);
  return s * Math.min(Math.max(osFontScale, 1), seniorFontCap(p));
}

export function seniorTapTarget(base: number, p: SeniorPrefs): number {
  return p.enabled ? Math.max(base, SENIOR_MIN_TAP) : base;
}

/** First launch: offer Kolay mod pre-enabled when the OS text is already clearly enlarged. */
export function shouldSuggestSenior(osFontScale: number): boolean {
  return osFontScale >= 1.3;
}

/** Tabs shown in Kolay mod: three or four big labelled destinations, nothing hidden behind gestures. */
export const SENIOR_TABS = ["index", "rehber", "ara", "ben"] as const;
export function seniorTabVisible(routeName: string, p: SeniorPrefs): boolean {
  return !p.enabled || (SENIOR_TABS as readonly string[]).includes(routeName);
}

type Palette = Record<string, string>;

/** First candidate that reaches `min` against every backdrop; otherwise the strongest one tried. */
export function liftContrast(candidates: string[], backdrops: string[], min: number): string {
  let best = candidates[0] ?? "";
  let bestWorst = -1;
  for (const c of candidates) {
    const worst = Math.min(...backdrops.map((b) => contrast(c, b)));
    if (worst >= min) return c;
    if (worst > bestWorst) {
      best = c;
      bestWorst = worst;
    }
  }
  return best;
}

/**
 * High-contrast palette derived from the normal tokens (no new colour literals): every text role and the
 * brand ink is lifted to AAA (7:1) on both the page and the card, borders become visible (3:1 UI rule),
 * on-colour pairs are checked too. Light and dark both work; AMOLED passes its own bg in.
 */
export function highContrastColors<T extends Palette>(colors: T, _scheme: ThemeName): T {
  const bgs = [colors.bg, colors.surface];
  // Candidates: the token itself, sibling tokens, then darker/lighter ramp steps of the same hue, then plain ink.
  const ink = (key: string, alt: string[] = [], ramp: string[] = []) =>
    liftContrast(
      [colors[key] as string, ...alt.map((k) => colors[k] as string), ...ramp, colors.text1 as string],
      bgs,
      AAA,
    );
  const out: Palette = { ...colors };
  out.text1 = liftContrast([colors.text1 as string], bgs, AAA);
  out.text2 = ink("text2");
  out.text3 = ink("text3", ["text2"]);
  out.brand = ink("brand", ["brandHover"]);
  out.brandHover = ink("brandHover", ["brand"]);
  out.accentText = ink("accentText", [], [palette.terracotta[700], palette.amber[300]]);
  // Red stays red (it is the one reserved alert colour); only its shade moves.
  out.breaking = ink("breaking", [], [palette.red[700], palette.red[600], palette.red[400]]);
  out.success = ink("success", [], [palette.olive[700], palette.olive[300]]);
  out.warning = ink("warning", [], [palette.amber[700], palette.amber[300]]);
  out.info = ink("info", [], [palette.sea[700], palette.sea[300]]);
  out.brandSoftText = liftContrast(
    [colors.brandSoftText as string, colors.text1 as string],
    [colors.brandSoft as string],
    AAA,
  );
  out.brandContrast = liftContrast(
    [colors.brandContrast as string, colors.bg as string, colors.text1 as string],
    [out.brand as string],
    AAA,
  );
  out.border = colors.borderStrong as string;
  out.borderStrong = liftContrast([colors.borderStrong as string, out.text2 as string], bgs, 4.5);
  out.focusRing = out.brand as string;
  return out as T;
}
