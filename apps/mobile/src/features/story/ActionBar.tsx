import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, GlassSurface, Icon, type IconName, PressableScale } from "@/components";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

export interface BarAction {
  key: string;
  icon: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  fill?: boolean;
  /** Spoken name when it differs from the visible label. */
  a11y?: string;
  /** Arrow icons mirror in right-to-left layouts. */
  directional?: boolean;
}

/**
 * Story action bar: the things people do with a story, always in reach and always labelled
 * (Geri, Yazı boyutu, Kaydet, Paylaş, Dinle). A floating glass pill above the home indicator.
 */
export function StoryActionBar({ actions, label }: { actions: BarAction[]; label?: string }) {
  const { colors, radii } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <GlassSurface
        floating
        radius={radii.xl + 4}
        style={styles.bar}
        accessibilityRole="toolbar"
        accessibilityLabel={label}
      >
        {actions.map((a) => (
          <PressableScale
            key={a.key}
            accessibilityRole="button"
            accessibilityLabel={a.a11y ?? a.label}
            accessibilityState={{ selected: !!a.active }}
            haptic="tap"
            onPress={a.onPress}
            style={styles.item}
          >
            <Icon
              name={a.icon}
              size={24}
              color={a.active ? "brand" : colors.text1}
              fill={a.fill}
              directional={a.directional}
            />
            <AppText
              variant="label"
              color={a.active ? "brand" : "text1"}
              numberOfLines={2}
              style={styles.label}
            >
              {a.label}
            </AppText>
          </PressableScale>
        ))}
      </GlassSurface>
    </View>
  );
}

/** Bottom space the scroll content needs so the last line clears the bar. */
export const ACTION_BAR_CLEARANCE = 112;

export function useBarLabels() {
  const t = useT();
  return {
    save: t("story.bar.save"),
    saved: t("story.bar.saved"),
    share: t("story.bar.share"),
    read: t("story.bar.read"),
  };
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", start: 0, end: 0, bottom: 0, paddingHorizontal: 16 },
  bar: { flexDirection: "row", paddingHorizontal: 6, paddingVertical: 6 },
  label: { textAlign: "center" },
  item: {
    flex: 1,
    minHeight: 60,
    alignItems: "center",
    // Icons share one baseline even when a label wraps to two lines ("Yazı boyutu").
    justifyContent: "flex-start",
    gap: 2,
    paddingTop: 6,
    paddingHorizontal: 2,
  },
});
