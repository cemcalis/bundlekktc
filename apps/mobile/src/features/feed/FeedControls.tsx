import { StyleSheet, View } from "react-native";
import { Icon, PressableScale, Segmented } from "@/components";
import { usePrefs } from "@/data";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

/**
 * Two small, always-labelled choices above the story list: order (newest / most read) and layout
 * (large cards / list). Remembered on the device. Hidden in Kolay mod, which keeps one plain list.
 */
export function FeedControls({ showSort }: { showSort: boolean }) {
  const t = useT();
  const { colors, radii } = useTheme();
  const { prefs, setPref } = usePrefs();
  const list = prefs.feedDensity === "list";
  return (
    <View style={styles.row}>
      {showSort ? (
        <View style={styles.flex}>
          <Segmented
            accessibilityLabel={t("feed.sortLabel")}
            items={[
              { key: "latest", label: t("feed.sortLatest") },
              { key: "popular", label: t("feed.sortPopular") },
            ]}
            value={prefs.feedSort}
            onChange={(k) => setPref("feedSort", k)}
          />
        </View>
      ) : (
        <View style={styles.flex} />
      )}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={list ? t("feed.toCard") : t("feed.toList")}
        haptic="tap"
        onPress={() => setPref("feedDensity", list ? "card" : "list")}
        style={[styles.density, { backgroundColor: colors.bgSunken, borderRadius: radii.md }]}
      >
        <Icon name={list ? "LayoutList" : "LayoutGrid"} size={20} color={colors.text1} />
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1 },
  density: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
