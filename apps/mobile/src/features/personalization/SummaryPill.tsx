import type { StoryCard } from "@ada/shared";
import { StyleSheet } from "react-native";
import { AppText, Icon, PressableScale } from "@/components";
import { usePT } from "@/features/catalog/strings";
import { openSummary } from "@/features/reader/summary-bus";
import { useTheme } from "@/theme";

/** Card "Özet" pill: opens the AI (or extractive) summary sheet without leaving the feed. */
export function SummaryPill({
  story,
}: {
  story: Pick<StoryCard, "shortId" | "slug" | "headline" | "flags">;
}) {
  const t = usePT();
  const { colors, radii } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={t("p.summary.pillA11y")}
      haptic="tap"
      hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
      onPress={() => openSummary(story)}
      style={[styles.pill, { backgroundColor: colors.accentSoft, borderRadius: radii.pill }]}
    >
      <Icon name={story.flags.hasAiSummary ? "Sparkles" : "FileText"} size={13} color="accentText" />
      <AppText variant="labelSm" color="accentText">
        {t("p.summary.pill")}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 10,
    minHeight: 26,
  },
});
