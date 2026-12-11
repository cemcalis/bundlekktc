import { useCallback, useRef } from "react";
import { ScrollView, type ScrollViewInstance, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, withSpring } from "react-native-reanimated";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { PressableScale } from "./Pressable";

export interface TabItem {
  key: string;
  label: string;
}

function Tab({
  item,
  active,
  onPress,
  onLayoutX,
}: {
  item: TabItem;
  active: boolean;
  onPress: () => void;
  onLayoutX: (x: number, w: number) => void;
}) {
  const { colors, motion, reducedMotion } = useTheme();
  const bar = useAnimatedStyle(() => ({
    opacity: reducedMotion ? (active ? 1 : 0) : withSpring(active ? 1 : 0, motion.spring.tab),
    transform: [{ scaleX: reducedMotion ? 1 : withSpring(active ? 1 : 0.35, motion.spring.tab) }],
  }));
  return (
    <PressableScale
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active }}
      haptic="tap"
      onPress={onPress}
      onLayout={(e) => onLayoutX(e.nativeEvent.layout.x, e.nativeEvent.layout.width)}
      style={styles.tab}
    >
      <AppText variant="label" color={active ? "text1" : "text3"}>
        {item.label}
      </AppText>
      <Animated.View style={[styles.bar, { backgroundColor: colors.brand }, bar]} />
    </PressableScale>
  );
}

export interface TabsProps {
  items: readonly TabItem[];
  value: string;
  onChange: (key: string) => void;
  /** Bleed to the screen edges and keep the gutter inside the scroller. */
  gutter?: number;
}

/**
 * Category tabs: text tabs, active = text1 + 3 pt brand underline (one accent, no category colours).
 * Underline scales in with the `tab` spring; the active tab scrolls into view.
 */
export function Tabs({ items, value, onChange, gutter = 16 }: TabsProps) {
  const { colors } = useTheme();
  const scroll = useRef<ScrollViewInstance>(null);
  const xs = useRef<Record<string, { x: number; w: number }>>({});
  const widthRef = useRef(0);
  const reveal = useCallback((key: string) => {
    const m = xs.current[key];
    if (m && widthRef.current)
      scroll.current?.scrollTo({ x: Math.max(0, m.x - (widthRef.current - m.w) / 2), animated: true });
  }, []);
  return (
    <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        onLayout={(e) => {
          widthRef.current = e.nativeEvent.layout.width;
        }}
        contentContainerStyle={{ paddingHorizontal: gutter - 12 }}
        accessibilityRole="tablist"
      >
        {items.map((item) => (
          <Tab
            key={item.key}
            item={item}
            active={item.key === value}
            onLayoutX={(x, w) => {
              xs.current[item.key] = { x, w };
            }}
            onPress={() => {
              onChange(item.key);
              reveal(item.key);
            }}
          />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tab: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 11, minHeight: 44, justifyContent: "center" },
  bar: {
    position: "absolute",
    start: 12,
    end: 12,
    bottom: 0,
    height: 3,
    borderTopStartRadius: 3,
    borderTopEndRadius: 3,
  },
});
