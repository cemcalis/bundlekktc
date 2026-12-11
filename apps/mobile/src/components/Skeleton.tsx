import { LinearGradient } from "expo-linear-gradient";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { type DimensionValue, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/theme";

const ShimmerCtx = createContext<SharedValue<number> | null>(null);

function useClock(active: boolean): SharedValue<number> {
  const { motion } = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    if (!active) {
      p.value = 0;
      return;
    }
    p.value = withRepeat(
      withTiming(1, { duration: motion.duration.shimmer, easing: Easing.linear }),
      -1,
      false,
    );
  }, [active, motion.duration.shimmer, p]);
  return p;
}

/** One shimmer clock per screen: wrap a skeleton list in this so every block sweeps in sync. */
export function ShimmerProvider({ children }: { children: ReactNode }) {
  const { reducedMotion } = useTheme();
  const clock = useClock(!reducedMotion);
  return <ShimmerCtx.Provider value={clock}>{children}</ShimmerCtx.Provider>;
}

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  radius?: number;
  style?: ViewStyle;
}

/** Placeholder block: `skeletonBase` with a 1.4 s highlight sweep; static under reduced motion. */
export function Skeleton({ width = "100%", height = 14, radius, style }: SkeletonProps) {
  const { colors, radii, reducedMotion } = useTheme();
  const shared = useContext(ShimmerCtx);
  const local = useClock(!shared && !reducedMotion);
  const clock = shared ?? local;
  const [w, setW] = useState(0);
  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(clock.value, [0, 1], [-w, w]) }],
  }));
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[
        {
          width,
          height,
          borderRadius: radius ?? radii.sm,
          backgroundColor: colors.skeletonBase,
          overflow: "hidden",
        },
        style,
      ]}
    >
      {!reducedMotion && w > 0 ? (
        <Animated.View style={[StyleSheet.absoluteFill, sweep]}>
          <LinearGradient
            colors={[colors.skeletonBase, colors.skeletonHighlight, colors.skeletonBase]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Same box model as the real StoryCard: media, then 3 text lines at 30/92/62 percent. */
export function SkeletonStoryCard({ variant = "standard" }: { variant?: "standard" | "compact" | "hero" }) {
  const { colors, radii } = useTheme();
  if (variant === "compact") {
    return (
      <View style={styles.compact} accessibilityElementsHidden>
        <View style={styles.compactText}>
          <Skeleton width="30%" height={10} />
          <Skeleton width="92%" height={15} />
          <Skeleton width="62%" height={15} />
        </View>
        <Skeleton width={88} height={66} radius={radii.md} />
      </View>
    );
  }
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
      ]}
      accessibilityElementsHidden
    >
      <Skeleton width="100%" height={variant === "hero" ? 260 : 190} radius={0} />
      <View style={styles.cardBody}>
        <Skeleton width="30%" height={10} />
        <Skeleton width="92%" height={18} />
        <Skeleton width="62%" height={18} />
        <Skeleton width="45%" height={12} />
      </View>
    </View>
  );
}

/** List skeleton with `aria-busy` semantics and a single shimmer clock. */
export function SkeletonList({
  count = 4,
  variant = "standard",
}: {
  count?: number;
  variant?: "standard" | "compact" | "hero";
}) {
  return (
    <ShimmerProvider>
      <View accessibilityState={{ busy: true }} accessibilityLabel="…" style={styles.list}>
        {Array.from({ length: count }, (_, i) => (
          <SkeletonStoryCard key={i} variant={i === 0 && variant === "standard" ? "hero" : variant} />
        ))}
      </View>
    </ShimmerProvider>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  cardBody: { padding: 16, gap: 10 },
  compact: { flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 12 },
  compactText: { flex: 1, gap: 8 },
});
