import { useEffect, useRef, useState } from "react";
import { I18nManager, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/theme";

/** Where the next theme change should originate (e.g. the toggle's centre, window coordinates). */
let origin: { x: number; y: number } | null = null;
export const setThemeRevealOrigin = (x: number, y: number) => {
  origin = { x, y };
};

/**
 * Theme-switch reveal. When the resolved colours change, a disc in the OLD background colour covers the
 * screen and collapses towards the origin, uncovering the new theme (an iris wipe, ~420 ms, transform
 * only). The disc is created on the frame of the change, so no flash of the new theme precedes it.
 * Reduced motion: a 140 ms dissolve of the same cover. First render and mode changes that keep the
 * same background colour are ignored.
 */
export function ThemeReveal() {
  const { colors, reducedMotion } = useTheme();
  const { width, height } = useWindowDimensions();
  const prev = useRef(colors.bg);
  const [cover, setCover] = useState<string | null>(null);
  const p = useSharedValue(1);
  const diameter = Math.hypot(width, height) * 2;
  const at = useRef({ x: width / 2, y: height });

  useEffect(() => {
    if (prev.current === colors.bg) return;
    const old = prev.current;
    prev.current = colors.bg;
    at.current = origin ?? { x: width / 2, y: height - 80 };
    origin = null;
    setCover(old);
    p.value = 1;
    p.value = withTiming(
      0,
      reducedMotion ? { duration: 140 } : { duration: 420, easing: Easing.bezier(0.16, 1, 0.3, 1) },
      (done) => {
        if (done) runOnJS(setCover)(null);
      },
    );
  }, [colors.bg, p, reducedMotion, width, height]);

  const disc = useAnimatedStyle(() =>
    reducedMotion ? { opacity: p.value } : { opacity: 1, transform: [{ scale: Math.max(0.001, p.value) }] },
  );
  if (!cover) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.top]}>
      <Animated.View
        style={[
          reducedMotion ? StyleSheet.absoluteFill : null,
          reducedMotion
            ? null
            : {
                position: "absolute",
                width: diameter,
                height: diameter,
                borderRadius: diameter / 2,
                // RN mirrors left/right in RTL while window coordinates stay physical, so mirror back.
                left: (I18nManager.isRTL ? width - at.current.x : at.current.x) - diameter / 2, // ada-allow-physical
                top: at.current.y - diameter / 2,
              },
          { backgroundColor: cover },
          disc,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({ top: { zIndex: 100, overflow: "hidden" } });
