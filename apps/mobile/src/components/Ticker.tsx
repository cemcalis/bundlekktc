import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { springs } from "@/lib/motion";
import { useTheme } from "@/theme";
import { AppText, type AppTextProps } from "./AppText";

export interface TickerProps extends Omit<AppTextProps, "children"> {
  value: number;
  /** Format for display (default: Intl-free `String`). Pass `useI18n().number` for locale digits. */
  format?: (n: number) => string;
}

/**
 * Number ticker for counters (likes, sources, followers): the old value rolls up and out while the new
 * one rolls in from below, direction following the change. Transform + opacity only; with reduced motion
 * the value swaps instantly. The first render never animates.
 */
export function Ticker({ value, format = String, ...text }: TickerProps) {
  const { reducedMotion } = useTheme();
  const [shown, setShown] = useState({ now: value, prev: value });
  const dir = useRef(1);
  const p = useSharedValue(1);
  useEffect(() => {
    if (value === shown.now) return;
    dir.current = value > shown.now ? 1 : -1;
    setShown({ now: value, prev: shown.now });
    if (reducedMotion) {
      p.value = 1;
      return;
    }
    p.value = 0;
    p.value = withSpring(1, springs.pop);
  }, [value, shown.now, reducedMotion, p]);
  const rise = 10;
  const next = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.value * 1.5),
    transform: [{ translateY: (1 - p.value) * rise * dir.current }],
  }));
  const prev = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - p.value * 2.2),
    transform: [{ translateY: -p.value * rise * dir.current }],
  }));
  return (
    <View style={styles.box} accessible accessibilityLabel={format(value)}>
      <Animated.View style={next}>
        <AppText {...text} importantForAccessibility="no">
          {format(shown.now)}
        </AppText>
      </Animated.View>
      {shown.prev !== shown.now ? (
        <Animated.View pointerEvents="none" style={[styles.prev, prev]}>
          <AppText {...text} importantForAccessibility="no">
            {format(shown.prev)}
          </AppText>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden" },
  prev: { position: "absolute", top: 0, start: 0 },
});
