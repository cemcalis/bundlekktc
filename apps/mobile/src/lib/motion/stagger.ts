import { useRef } from "react";
import { FadeInDown } from "react-native-reanimated";
import { useTheme } from "@/theme";

const seen = new Set<string>();

/**
 * Entrance stagger for the first render of a list only. Returns a Reanimated `entering` builder for the
 * first `motion.stagger.maxItems` items, once per `scope` per app session (so recycled FlashList cells,
 * refetches and tab revisits never replay it), or `undefined` (reduced motion, later items).
 * Layout animations are never used inside recycled cells beyond this one-shot entrance.
 */
export function useFirstRenderOnly(scope: string, index: number) {
  const { motion, reducedMotion } = useTheme();
  const decided = useRef<boolean | null>(null);
  if (decided.current === null) {
    decided.current = !reducedMotion && index < motion.stagger.maxItems && !seen.has(`${scope}:${index}`);
    if (decided.current) seen.add(`${scope}:${index}`);
  }
  return decided.current
    ? FadeInDown.delay(index * motion.stagger.item).duration(motion.duration.base)
    : undefined;
}
