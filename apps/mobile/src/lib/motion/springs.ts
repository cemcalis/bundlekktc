import { motion } from "@ada/tokens";

/**
 * Spring presets for Reanimated 4 `withSpring`. The five token springs stay the base; these add the
 * physics the liquid UI needs. All values are plain objects so worklets can capture them.
 */
export const springs = {
  ...motion.spring,
  /** Tab-bar selection indicator: slightly under-damped so it overshoots a hair ("liquid"). */
  indicator: { damping: 20, stiffness: 340, mass: 0.85 },
  /** Glass pieces merging / splitting (floating buttons, mini-player). */
  morph: { damping: 18, stiffness: 260, mass: 0.9 },
  /** Like / save pop. */
  pop: { damping: 11, stiffness: 420, mass: 0.7 },
  /** Hero parallax settle and matched-geometry transition. */
  hero: { damping: 26, stiffness: 210, mass: 1 },
  /** Kısa fling release. */
  fling: { damping: 20, stiffness: 190, mass: 1 },
  /** Never overshoots; used for reduced motion fallbacks that still want a settle. */
  calm: { damping: 40, stiffness: 300, mass: 1, overshootClamping: true },
} as const;

export const timings = {
  crossfade: motion.duration.base,
  reveal: motion.duration.page,
  ticker: 420,
} as const;

/** Rubber band: resistance grows with distance (iOS-like). `limit` = distance where it flattens out. */
export function rubberBand(offset: number, limit: number, strength = 0.55): number {
  "worklet";
  if (offset === 0) return 0;
  const sign = offset < 0 ? -1 : 1;
  const x = Math.abs(offset);
  return sign * ((1 - 1 / ((x * strength) / limit + 1)) * limit);
}

/** Maps a drag distance to a stack-depth progress 0..1 (Kısa). */
export function clamp01(v: number): number {
  "worklet";
  return Math.min(1, Math.max(0, v));
}
