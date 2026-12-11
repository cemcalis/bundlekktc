import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { hapticMap } from "@/lib/motion";
import { useTheme } from "@/theme";
import { GlassSurface } from "./Glass";
import { Icon } from "./Icon";

const THRESHOLD = 72;

/**
 * Custom pull-to-refresh indicator for iOS rubber-band overscroll: a small glass orb drops from under the
 * status bar, its arrow rotates with the pull, a detent tick fires when the threshold is crossed, and
 * it shows a spinner while `refreshing`. The native RefreshControl still performs the refresh (its own
 * spinner is made transparent), so this is purely visual. Android uses the native indicator.
 */
export function PullIndicator({
  scrollY,
  refreshing,
}: {
  scrollY: SharedValue<number>;
  refreshing?: boolean;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  useAnimatedReaction(
    () => scrollY.value <= -THRESHOLD,
    (past, was) => {
      if (past && !was) runOnJS(hapticMap.detent)();
    },
  );
  const orb = useAnimatedStyle(() => {
    const pull = Math.max(0, -scrollY.value);
    const p = interpolate(pull, [0, THRESHOLD], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: refreshing ? 1 : p,
      transform: [
        {
          translateY: refreshing
            ? 6
            : interpolate(pull, [0, THRESHOLD * 1.4], [-24, 10], Extrapolation.CLAMP),
        },
        { scale: refreshing ? 1 : 0.6 + 0.4 * p },
      ],
    };
  });
  const arrow = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${interpolate(-scrollY.value, [0, THRESHOLD], [0, 180], Extrapolation.CLAMP)}deg` },
    ],
  }));
  if (Platform.OS !== "ios") return null;
  return (
    <View pointerEvents="none" style={[styles.host, { top: insets.top + 4 }]}>
      <Animated.View style={orb}>
        <GlassSurface tier="icon" floating radius={20} style={styles.orb}>
          {refreshing ? (
            <ActivityIndicator color={colors.brand} />
          ) : (
            <Animated.View style={arrow}>
              <Icon name="ArrowDown" size={18} color="brand" />
            </Animated.View>
          )}
        </GlassSurface>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", start: 0, end: 0, alignItems: "center", zIndex: 25 },
  orb: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
});
