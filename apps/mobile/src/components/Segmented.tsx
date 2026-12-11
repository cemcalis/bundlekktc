import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { PressableScale } from "./Pressable";

export interface SegmentItem<K extends string = string> {
  key: K;
  label: string;
}

function Segment({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const { colors, radii, shadow, motion, reducedMotion, isSenior } = useTheme();
  const fade = useAnimatedStyle(() => ({
    opacity: withTiming(active ? 1 : 0, { duration: reducedMotion ? 1 : motion.duration.fast }),
  }));
  return (
    <PressableScale
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, checked: active }}
      haptic="tap"
      onPress={onPress}
      style={styles.segment}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: colors.surfaceRaised, borderRadius: radii.sm, ...shadow(1) },
          fade,
        ]}
      />
      <AppText
        variant="label"
        color={active ? "text1" : "text2"}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={isSenior ? 0.7 : 0.85}
        style={styles.label}
      >
        {label}
      </AppText>
    </PressableScale>
  );
}

export interface SegmentedProps<K extends string> {
  items: readonly SegmentItem<K>[];
  value: K;
  onChange: (key: K) => void;
  accessibilityLabel?: string;
}

/** bgSunken track with a raised selected segment (Tarafsız/Orijinal, Özet/Metin, theme picker). */
export function Segmented<K extends string>({
  items,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedProps<K>) {
  const { colors, radii } = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[styles.track, { backgroundColor: colors.bgSunken, borderRadius: radii.md }]}
    >
      {items.map((it) => (
        <Segment key={it.key} label={it.label} active={it.key === value} onPress={() => onChange(it.key)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: "row", padding: 3, gap: 2 },
  label: { textAlign: "center" },
  segment: { flex: 1, minHeight: 38, alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
});
