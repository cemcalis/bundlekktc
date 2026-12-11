import type { Headline } from "@ada/shared";
import { AccessibilityInfo, StyleSheet } from "react-native";
import { AppText, Icon, PressableScale } from "@/components";
import { track, usePrefs } from "@/data";
import { usePT } from "@/features/catalog/strings";
import { useTheme } from "@/theme";

/** True when Ada rewrote the headline and a different original exists (mark + toggle make sense). */
export const hasAlternateHeadline = (h: Headline) => h.isAi && h.original.trim() !== h.text.trim();

/**
 * Permanent "AI başlığı düzenledi" mark (Bundle parity: the reader always sees a rewrite and flips to the
 * publisher's original in one tap). The flip is the global headline preference, so every card follows.
 * Renders nothing for headlines AI did not touch.
 */
export function HeadlineMark({ headline, onImage = false }: { headline: Headline; onImage?: boolean }) {
  const t = usePT();
  const { colors, radii, onImage: onImg } = useTheme();
  const { prefs, setPref } = usePrefs();
  if (!hasAlternateHeadline(headline)) return null;
  const original = prefs.headlineMode === "original";
  const label = original ? t("p.mark.showingOriginal") : t("p.mark.aiEdited");
  const hint = original ? t("p.mark.hintToNeutral") : t("p.mark.hintToOriginal");
  const fg = onImage ? onImg : original ? colors.text1 : colors.brandSoftText;
  return (
    <PressableScale
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: original }}
      haptic="tap"
      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      onPress={() => {
        const to = original ? "neutral" : "original";
        setPref("headlineMode", to);
        track("original_headline_toggle", { to });
        AccessibilityInfo.announceForAccessibility(
          original ? t("p.mark.hintToOriginal") : t("p.mark.hintToNeutral"),
        );
      }}
      style={[
        styles.pill,
        {
          borderRadius: radii.pill,
          backgroundColor: onImage ? colors.overlay : original ? colors.bgSunken : colors.brandSoft,
        },
      ]}
    >
      <Icon name="Sparkles" size={13} color={fg} />
      <AppText variant="labelSm" color={fg} numberOfLines={1}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 10,
    minHeight: 26,
  },
});
