import { withJitter } from "./health";

/**
 * Fast tier (push-realtime): top sources (agencies, officials and heavy-weight newspapers/portals/TV) are polled every
 * 60-120 s while they publish and back off towards 5 minutes while quiet; every other feed keeps its configured
 * `intervalMin`. Cheap by design: conditional GET (ETag / Last-Modified) answers 304, the per-host limiter still caps
 * one request per second per host, and only the best N feeds qualify.
 *
 * Env (all optional): ADA_FAST_TIER=0|1 (default on, off under NODE_ENV=test), ADA_FAST_TIER_FLOOR_SEC (90),
 * ADA_FAST_TIER_MAX_SEC (300), ADA_FAST_TIER_MIN_WEIGHT (0.8), ADA_FAST_TIER_MAX_FEEDS (30).
 */
export const FAST_KINDS = new Set(["agency", "official", "newspaper", "portal", "tv"]);

interface FeedState {
  quiet: number;
}
const state = new Map<string, FeedState>();
const members = new Set<string>();

const num = (v: string | undefined, d: number): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};

export interface FastTierInput {
  feedId: string;
  intervalMin: number;
  weight: number;
  kind: string;
  /** the fetch that just finished produced new articles */
  hadNew: boolean;
}

/** Delay until the next poll in ms, or null when the feed is not in the fast tier (use the normal interval). */
export function fastTierDelayMs(
  i: FastTierInput,
  random: () => number = Math.random,
  env: Record<string, string | undefined> = process.env,
): number | null {
  const flag = env.ADA_FAST_TIER;
  const enabled =
    flag !== undefined && flag !== "" ? flag === "1" || flag === "true" : env.NODE_ENV !== "test";
  if (!enabled) return null;
  const eligible =
    FAST_KINDS.has(i.kind) &&
    (i.weight >= num(env.ADA_FAST_TIER_MIN_WEIGHT, 0.8) || i.kind === "agency" || i.kind === "official");
  if (!eligible) return null;
  if (!members.has(i.feedId)) {
    if (members.size >= num(env.ADA_FAST_TIER_MAX_FEEDS, 30)) return null;
    members.add(i.feedId);
  }
  const floorMs = num(env.ADA_FAST_TIER_FLOOR_SEC, 90) * 1000;
  const ceilMs = Math.min(i.intervalMin * 60_000, num(env.ADA_FAST_TIER_MAX_SEC, 300) * 1000);
  if (floorMs >= i.intervalMin * 60_000) return null;
  const s = state.get(i.feedId) ?? { quiet: 0 };
  s.quiet = i.hadNew ? 0 : s.quiet + 1;
  state.set(i.feedId, s);
  return withJitter(Math.min(Math.max(ceilMs, floorMs), floorMs * 1.5 ** s.quiet), random);
}

/** Test hook. */
export function resetFastTier(): void {
  state.clear();
  members.clear();
}
