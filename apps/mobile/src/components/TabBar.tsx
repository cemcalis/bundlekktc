import type { Tabs } from "expo-router";
import { type ComponentProps, useCallback, useEffect, useMemo, useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useConfig } from "@/data/hooks";
import "@/features/catalog/strings";
import { type SKey, useST } from "@/features/settings/senior-strings";
import { useI18n } from "@/i18n";
import { springs } from "@/lib/motion";
import { seniorTabVisible, useTheme, withAlpha } from "@/theme";
import { AppText } from "./AppText";
import { BlurTargetProvider, blurTargetRef, GlassGroup, GlassSurface } from "./Glass";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { MiniPlayerHost } from "./MiniPlayer";
import { PressableScale } from "./Pressable";
import { useChromeInsets } from "./Toast";

type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];

const TABS: Record<string, { icon: IconName; label: string }> = {
  index: { icon: "House", label: "tab.akis" },
  rehber: { icon: "MapPinned", label: "tab.rehber" },
  kesfet: { icon: "Compass", label: "tab.kesfet" },
  kisa: { icon: "Zap", label: "p.tab.kisa" },
  ara: { icon: "Search", label: "tab.ara" },
  ben: { icon: "UserRound", label: "tab.ben" },
};

const BAR_HEIGHT = 62;
const BAR_HEIGHT_SENIOR = 84; // Kolay mod: 56 pt targets plus icon and a full-size label
const INSET = 6; // padding between the glass edge and the selection capsule

function TabButton({
  name,
  focused,
  onPress,
  onLongPress,
}: {
  name: string;
  focused: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { reducedMotion, isSenior } = useTheme();
  const { t } = useI18n();
  const st = useST();
  const meta = TABS[name];
  const lift = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    lift.value = reducedMotion
      ? withTiming(focused ? 1 : 0, { duration: 140 })
      : withSpring(focused ? 1 : 0, springs.pop);
  }, [focused, lift, reducedMotion]);
  // Active icon lifts and scales a touch (transform only); labels never move so layout stays still.
  const icon = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(lift.value, [0, 1], [0, -1]) },
      { scale: interpolate(lift.value, [0, 1], [1, 1.1]) },
    ],
  }));
  if (!meta) return null;
  // Kolay mod: plain words ("Ana sayfa", "Ayarlar"), bigger icon, label never truncated to a single short word.
  const label = isSenior ? st(`senior.tab.${name}` as SKey) : t(meta.label as "tab.akis");
  const ink = focused ? "brand" : "text2";
  return (
    <PressableScale
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      haptic={focused ? undefined : "tap"}
      onPress={onPress}
      onLongPress={onLongPress}
      style={styles.tab}
    >
      <Animated.View style={icon}>
        <Icon name={meta.icon} size={isSenior ? 30 : 23} color={ink} strokeWidth={focused ? 2.25 : 1.75} />
      </Animated.View>
      <AppText variant="labelSm" color={ink} numberOfLines={1} maxFontSizeMultiplier={1.15}>
        {label}
      </AppText>
    </PressableScale>
  );
}

/**
 * Floating glass tab bar. A single capsule morphs between tabs: it travels on a spring and stretches
 * in proportion to the remaining distance (liquid feel), transform only, UI thread. Reduced motion:
 * the capsule cross-fades into place. Sits inside the safe area with a margin so content scrolls under
 * it; the scene clearance (see chrome.tsx) comes from the measured height.
 */
export function AdaTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { colors, radii, reducedMotion, isSenior, senior } = useTheme();
  const { t, isRTL: isRtl } = useI18n();
  const insets = useSafeAreaInsets();
  const { set } = useChromeInsets();
  // Kısa is a tab only when config.tabs enables it (the route stays reachable from the feed header).
  const kisaOn = useConfig().data?.tabs.find((x) => x.id === "kisa")?.enabled ?? false;
  const visible = useMemo(
    () =>
      state.routes.filter(
        (r) =>
          !(r.name === "kisa" && !kisaOn && state.routes[state.index]?.name !== "kisa") &&
          (seniorTabVisible(r.name, senior) || r.key === state.routes[state.index]?.key),
      ),
    [state.routes, state.index, kisaOn, senior],
  );
  const activeKey = state.routes[state.index]?.key;
  const activeVisible = Math.max(
    0,
    visible.findIndex((r) => r.key === activeKey),
  );
  const focusedName = state.routes[state.index]?.name ?? "index";

  const [barW, setBarW] = useState(0);
  const slot = barW > 0 ? (barW - INSET * 2) / Math.max(1, visible.length) : 0;
  const x = useSharedValue(0);
  const target = useSharedValue(0);
  const placed = useSharedValue(0);
  const fade = useSharedValue(1);
  const slotW = useSharedValue(0);
  const bottomGap = Math.max(insets.bottom, 10) - (insets.bottom > 0 ? 4 : 0);

  useEffect(() => {
    slotW.value = slot;
    const to = (isRtl ? -1 : 1) * activeVisible * slot;
    target.value = to;
    if (placed.value === 0 || slot === 0) {
      x.value = to;
      placed.value = slot > 0 ? 1 : 0;
    } else if (reducedMotion) {
      fade.value = withTiming(0, { duration: 70 }, () => {
        x.value = to;
        fade.value = withTiming(1, { duration: 140 });
      });
    } else {
      x.value = withSpring(to, springs.indicator);
    }
  }, [activeVisible, slot, x, target, placed, slotW, reducedMotion, fade, isRtl]);

  const stretch = useDerivedValue(() => {
    const d = slotW.value > 0 ? Math.min(1, Math.abs(target.value - x.value) / slotW.value) : 0;
    return 1 + d * 0.32;
  });
  const capsule = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ translateX: x.value }, { scaleX: stretch.value }],
  }));

  const onLayout = useCallback((e: LayoutChangeEvent) => setBarW(e.nativeEvent.layout.width), []);
  const onOuterLayout = useCallback(
    (e: LayoutChangeEvent) => set(Math.ceil(e.nativeEvent.layout.height)),
    [set],
  );

  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { paddingBottom: bottomGap }]}
      onLayout={onOuterLayout}
    >
      <BlurTargetProvider value={blurTargetRef(focusedName)}>
        <View pointerEvents="box-none" style={styles.col}>
          <MiniPlayerHost />
          <GlassGroup pointerEvents="box-none">
            <GlassSurface
              floating
              interactive
              radius={radii.pill}
              blurKey={focusedName}
              style={[styles.bar, isSenior ? styles.barSenior : null]}
              accessibilityRole="tablist"
              accessibilityLabel={t("a.a11y.tabBar")}
              onLayout={onLayout}
            >
              {slot > 0 ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.capsule,
                    {
                      width: slot,
                      backgroundColor: withAlpha(colors.brand, 0.16),
                      borderRadius: radii.pill,
                    },
                    capsule,
                  ]}
                />
              ) : null}
              {visible.map((route) => {
                const focused = route.key === activeKey;
                return (
                  <TabButton
                    key={route.key}
                    name={route.name}
                    focused={focused}
                    onPress={() => {
                      const e = emitter.emit({
                        type: "tabPress",
                        target: route.key,
                        canPreventDefault: true,
                      });
                      if (!focused && !e.defaultPrevented) navigateToTab(route.key);
                    }}
                    onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
                  />
                );
              })}
            </GlassSurface>
          </GlassGroup>
        </View>
      </BlurTargetProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  // Absolute so scenes extend underneath the glass; `box-none` keeps the gaps tappable-through.
  host: {
    position: "absolute",
    start: 0,
    end: 0,
    bottom: 0,
    zIndex: 30,
    alignItems: "center",
    paddingHorizontal: 14,
  },
  col: { width: "100%", maxWidth: 520, gap: 8 },
  bar: { flexDirection: "row", height: BAR_HEIGHT, padding: INSET, alignItems: "stretch" },
  barSenior: { height: BAR_HEIGHT_SENIOR },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 999 },
  capsule: { position: "absolute", start: INSET, top: INSET, bottom: INSET },
});
