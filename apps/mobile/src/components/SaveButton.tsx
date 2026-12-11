import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { hapticMap, springs } from "@/lib/motion";
import { useTheme, withAlpha } from "@/theme";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { PressableScale } from "./Pressable";

export interface SaveButtonProps {
  active: boolean;
  onToggle: () => void;
  accessibilityLabel: string;
  /** Icon (default Bookmark; Heart / UserPlus for like / follow). */
  icon?: IconName;
  /** White ink for use on photos. */
  light?: boolean;
  size?: number;
}

/**
 * Like / save / follow morph: on activation the glyph squashes, pops past full size on a spring while
 * its fill flips on, and a ring expands and fades once (haptic success). On deactivation it just
 * settles back. Reduced motion: no pop or ring, the fill switches instantly.
 */
export function SaveButton({
  active,
  onToggle,
  accessibilityLabel,
  icon = "Bookmark",
  light,
  size = 20,
}: SaveButtonProps) {
  const { colors, onImage, reducedMotion } = useTheme();
  const pop = useSharedValue(1);
  const ring = useSharedValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reducedMotion) return;
    if (active) {
      pop.value = withSequence(withTiming(0.72, { duration: 70 }), withSpring(1, springs.pop));
      ring.value = 0;
      ring.value = withTiming(1, { duration: 480, easing: Easing.out(Easing.cubic) });
    } else {
      pop.value = withSequence(withTiming(0.9, { duration: 60 }), withSpring(1, springs.press));
    }
  }, [active, pop, ring, reducedMotion]);
  const glyph = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.5 * (1 - ring.value),
    transform: [{ scale: 0.6 + ring.value * 1.1 }],
  }));
  const ink = light ? onImage : active ? "brand" : "text2";
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      onPress={() => {
        if (!active) hapticMap.like();
        else hapticMap.tap();
        onToggle();
      }}
      style={styles.btn}
    >
      <View style={styles.center}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.ring,
            {
              borderColor: light ? onImage : withAlpha(colors.brand, 0.9),
              width: size + 14,
              height: size + 14,
            },
            ringStyle,
          ]}
        />
        <Animated.View style={glyph}>
          <Icon name={icon} size={size} color={ink} fill={active} />
        </Animated.View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  center: { alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", borderWidth: 2, borderRadius: 999 },
});
