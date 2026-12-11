import { haptic } from "@/lib/haptics";

/**
 * Haptic map for the liquid UI (one place, so the feel is consistent):
 *  - tap        selection tick: chips, tabs, toggles
 *  - detent     light impact when a drag crosses a commit threshold (sheet dismiss, Kısa swipe, pull-to-refresh)
 *  - commit     medium impact when the gesture is released past the threshold
 *  - like       success notification when saving / following
 */
export const hapticMap = {
  tap: () => haptic("tap"),
  detent: () => haptic("press"),
  commit: () => haptic("swipeCommit"),
  like: () => haptic("success"),
  refresh: () => haptic("pullRefresh"),
} as const;

/** Fire `fn` once each time `value` crosses `threshold` (call from JS via runOnJS). */
export function createDetent(threshold: number, fn: () => void) {
  let past = false;
  return (value: number) => {
    const now = Math.abs(value) >= threshold;
    if (now && !past) fn();
    past = now;
  };
}
