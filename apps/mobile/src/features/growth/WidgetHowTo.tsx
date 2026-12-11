import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { AppText, Icon } from "@/components";
import { useTheme } from "@/theme";
import { type GT, useG } from "./strings";

/**
 * iOS has no "add widget" API, so Ada shows the four taps as a short loop: touch and hold -> "+" -> pick Ada -> "Add
 * Widget". Pure views and opacity/scale (no images, no video). Reduced motion and Kolay mod get the same four steps as a
 * still list: nothing moves.
 */
const STEPS = 4;
const LOOP_MS = 9000;

function Scene({
  n,
  progress,
  children,
}: {
  n: number;
  progress: { value: number };
  children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const p = progress.value * STEPS; // 0..4
    const d = Math.abs(((p - n + STEPS / 2 + STEPS) % STEPS) - STEPS / 2); // distance to this step on the loop
    return { opacity: interpolate(d, [0, 0.35, 0.6], [1, 1, 0], "clamp") };
  });
  return <Animated.View style={[StyleSheet.absoluteFill, styles.center, style]}>{children}</Animated.View>;
}

function Tile({ on }: { on?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.tile,
        {
          backgroundColor: on ? colors.brandSoft : colors.bgSunken,
          borderColor: on ? colors.brand : colors.border,
        },
      ]}
    />
  );
}

function Scenes({ g, progress }: { g: GT; progress: { value: number } }) {
  const { colors } = useTheme();
  const pulse = useAnimatedStyle(() => {
    const p = progress.value * STEPS;
    const f = p % 1;
    return {
      transform: [{ scale: interpolate(f, [0, 1], [0.6, 1.5]) }],
      opacity: interpolate(f, [0, 0.7, 1], [0.5, 0.25, 0]),
    };
  });
  const grid = (
    <View style={styles.grid}>
      {Array.from({ length: 8 }, (_, i) => (
        <Tile key={i} />
      ))}
    </View>
  );
  return (
    <>
      <Scene n={0} progress={progress}>
        {grid}
        <Animated.View style={[styles.ripple, { backgroundColor: colors.brand }, pulse]} />
      </Scene>
      <Scene n={1} progress={progress}>
        {grid}
        <View style={[styles.plus, { backgroundColor: colors.brand }]}>
          <Icon name="Plus" size={20} color={colors.brandContrast} />
        </View>
      </Scene>
      <Scene n={2} progress={progress}>
        <View style={styles.list}>
          <View style={[styles.row, { backgroundColor: colors.brandSoft, borderColor: colors.brand }]}>
            <Icon name="Newspaper" size={20} color={colors.brand} />
            <AppText variant="label" color="brandSoftText">
              Ada
            </AppText>
          </View>
          <View style={[styles.row, { backgroundColor: colors.bgSunken, borderColor: colors.border }]} />
          <View style={[styles.row, { backgroundColor: colors.bgSunken, borderColor: colors.border }]} />
        </View>
      </Scene>
      <Scene n={3} progress={progress}>
        <View style={[styles.widget, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.line, { backgroundColor: colors.text3, width: "80%" }]} />
          <View style={[styles.line, { backgroundColor: colors.bgSunken, width: "95%" }]} />
          <View style={[styles.line, { backgroundColor: colors.bgSunken, width: "70%" }]} />
        </View>
        <View style={[styles.add, { backgroundColor: colors.brand }]}>
          <AppText variant="labelSm" color="brandContrast">
            {g("growth.guide.ios4").replace(/[“”"]/g, "")}
          </AppText>
        </View>
      </Scene>
    </>
  );
}

export function WidgetHowTo({ still = false }: { still?: boolean }) {
  const g = useG();
  const { colors, reducedMotion, isSenior } = useTheme();
  const progress = useSharedValue(0);
  const calm = still || reducedMotion || isSenior;
  useEffect(() => {
    if (calm) return;
    progress.value = 0;
    progress.value = withRepeat(withTiming(1, { duration: LOOP_MS, easing: Easing.linear }), -1, false);
    return () => {
      progress.value = 0;
    };
  }, [calm, progress]);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={g("growth.guide.anim")}
      style={[styles.stage, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      {calm ? (
        <View style={styles.center}>
          <View style={styles.grid}>
            {Array.from({ length: 8 }, (_, i) => (
              <Tile key={i} on={i === 4} />
            ))}
          </View>
        </View>
      ) : (
        <Scenes g={g} progress={progress} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { height: 168, borderRadius: 20, borderWidth: 1, overflow: "hidden" },
  center: { alignItems: "center", justifyContent: "center", flex: 1 },
  grid: { width: 176, flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "center" },
  tile: { width: 36, height: 36, borderRadius: 10, borderWidth: 1 },
  ripple: { position: "absolute", width: 64, height: 64, borderRadius: 32 },
  plus: {
    position: "absolute",
    top: 14,
    start: 14,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  list: { width: 220, gap: 8 },
  row: {
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 8,
  },
  widget: {
    width: 190,
    height: 84,
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 8,
    justifyContent: "center",
  },
  line: { height: 8, borderRadius: 4 },
  add: {
    position: "absolute",
    bottom: 12,
    paddingHorizontal: 14,
    height: 28,
    borderRadius: 14,
    justifyContent: "center",
  },
});
