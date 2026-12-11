import type { StoryCard } from "@ada/shared";
import { StyleSheet, View } from "react-native";
import { AppText, Icon, PressableScale } from "@/components";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

/** Slim red ribbon, only rendered when the API reports breaking stories. The red is reserved for this. */
export function BreakingRibbon({
  stories,
  onPress,
}: {
  stories: readonly StoryCard[];
  onPress: (s: StoryCard) => void;
}) {
  const t = useT();
  const { colors, radii } = useTheme();
  const lead = stories[0];
  if (!lead) return null;
  return (
    <PressableScale
      accessibilityRole="link"
      accessibilityLabel={`${t("feed.breakingTag")}. ${lead.headline.text}`}
      onPress={() => onPress(lead)}
      style={[styles.ribbon, { backgroundColor: colors.breakingSoft, borderRadius: radii.md }]}
    >
      <View style={styles.top}>
        <View style={[styles.tag, { backgroundColor: colors.breaking, borderRadius: radii.xs }]}>
          <Icon name="Zap" size={12} color="onBreaking" fill />
          <AppText variant="overline" color="onBreaking" maxFontSizeMultiplier={1.1}>
            {t("feed.breakingTag")}
          </AppText>
        </View>
        {stories.length > 1 ? (
          <AppText variant="caption" color="text2">
            {t("feed.breakingMore", { count: stories.length - 1 })}
          </AppText>
        ) : null}
        <View style={styles.spacer} />
        <Icon name="ChevronRight" size={18} color="text2" directional />
      </View>
      <AppText variant="label" numberOfLines={2}>
        {lead.headline.text}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  ribbon: { gap: 8, paddingVertical: 12, paddingHorizontal: 16 },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  spacer: { flex: 1 },
  tag: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4, paddingHorizontal: 8 },
});
