import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  type SharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { blurTargetRef, GlassSurface } from "./Glass";
import { useGutter } from "./Layout";

/**
 * Scroll offset as a shared value + an animated scroll handler. `onOffset` (JS) is only called every
 * `step` points so screens that still want a JS offset (scroll memory, "new stories" pill) stay cheap.
 */
export function useScrollY(onOffset?: (y: number) => void, step = 48) {
  const y = useSharedValue(0);
  const last = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      y.value = e.contentOffset.y;
      if (onOffset && Math.abs(e.contentOffset.y - last.value) >= step) {
        last.value = e.contentOffset.y;
        runOnJS(onOffset)(e.contentOffset.y);
      }
    },
  });
  return { y, onScroll };
}

export interface GlassHeaderProps {
  /** Scroll offset of the content that passes underneath. */
  scrollY: SharedValue<number>;
  /** Condensed title shown once the large title has scrolled away. */
  title?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Scroll distance over which the glass fades in (default 36). */
  range?: number;
  /** Content row height below the status bar (default 48). */
  height?: number;
  /** Name of the `BlurSource` wrapping the scrolling content (Android blurs it; other platforms ignore it). */
  blurName?: string;
}

/**
 * Condensing glass navigation header. It is invisible at rest (the large title belongs to the content),
 * then, as the content scrolls under it, the glass fades in and the small title rises into place.
 * Opacity + transform only. Place it as the last child of a relatively positioned screen (zIndex header).
 */
export function GlassHeader({
  scrollY,
  title,
  leading,
  trailing,
  range = 36,
  height = 48,
  blurName,
}: GlassHeaderProps) {
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  const { radii, colors } = useTheme();
  const glass = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [range * 0.4, range], [0, 1], Extrapolation.CLAMP),
  }));
  const small = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [range * 0.8, range * 1.6], [0, 1], Extrapolation.CLAMP),
    transform: [
      { translateY: interpolate(scrollY.value, [range * 0.8, range * 1.6], [6, 0], Extrapolation.CLAMP) },
    ],
  }));
  const total = insets.top + height;
  return (
    <View pointerEvents="box-none" style={[styles.host, { height: total }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, glass]}>
        <GlassSurface
          radius={0}
          rim={false}
          blurTarget={blurName ? blurTargetRef(blurName) : undefined}
          blurKey={blurName}
          clipStyle={{ borderBottomStartRadius: radii.xl, borderBottomEndRadius: radii.xl }}
          style={StyleSheet.absoluteFill}
        >
          <View style={[styles.rule, { backgroundColor: colors.border }]} />
        </GlassSurface>
      </Animated.View>
      <View
        pointerEvents="box-none"
        style={[styles.row, { paddingTop: insets.top, paddingHorizontal: gutter }]}
      >
        <View style={styles.side}>{leading}</View>
        <Animated.View pointerEvents="none" style={[styles.titleBox, small]}>
          {title ? (
            <AppText variant="label" numberOfLines={1} accessibilityRole="header">
              {title}
            </AppText>
          ) : null}
        </Animated.View>
        <View style={[styles.side, styles.end]}>{trailing}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", top: 0, start: 0, end: 0, zIndex: 20 },
  row: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  side: { minWidth: 44, flexDirection: "row", alignItems: "center" },
  end: { justifyContent: "flex-end" },
  titleBox: { flex: 1, alignItems: "center" },
  rule: { position: "absolute", bottom: 0, start: 0, end: 0, height: StyleSheet.hairlineWidth },
});
