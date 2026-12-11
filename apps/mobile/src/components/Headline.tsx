import type { Headline as HeadlineData } from "@ada/shared";
import type { TypeRole } from "@ada/tokens";
import { useEffect, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { track } from "@/data/analytics";
import { usePrefs } from "@/data/prefs";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { PressableScale } from "./Pressable";

/** Which headline to show + the toggle. The original headline is ALWAYS reachable when Ada rewrote it. */
export function useHeadline(h: HeadlineData) {
  const { prefs } = usePrefs();
  const [original, setOriginal] = useState(prefs.headlineMode === "original");
  useEffect(() => setOriginal(prefs.headlineMode === "original"), [prefs.headlineMode]);
  const canToggle = h.isAi && h.original.trim() !== h.text.trim();
  const showOriginal = canToggle && original;
  return {
    text: showOriginal ? h.original : h.text,
    isOriginal: showOriginal || !canToggle,
    canToggle,
    toggle: () => setOriginal((v) => !v),
  };
}

export interface HeadlineProps {
  headline: HeadlineData;
  variant?: Extract<TypeRole, "h1" | "h2" | "cardHero" | "cardTitle" | "cardCompact">;
  numberOfLines?: number;
  /** Render the permanent "Orijinal başlık" toggle under the text. */
  toggle?: boolean;
  color?: string;
}

/** Headline in Fraunces + (optionally) the permanent original-headline toggle. */
export function Headline({
  headline,
  variant = "cardTitle",
  numberOfLines,
  toggle,
  color = "text1",
}: HeadlineProps) {
  const { text, isOriginal, canToggle, toggle: flip } = useHeadline(headline);
  return (
    <View style={styles.wrap}>
      <AppText variant={variant} color={color} numberOfLines={numberOfLines} accessibilityRole="header">
        {text}
      </AppText>
      {toggle && canToggle ? <OriginalHeadlineToggle showingOriginal={isOriginal} onToggle={flip} /> : null}
    </View>
  );
}

export function OriginalHeadlineToggle({
  showingOriginal,
  onToggle,
}: {
  showingOriginal: boolean;
  onToggle: () => void;
}) {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const label = showingOriginal ? t("action.neutralHeadline") : t("action.originalHeadline");
  return (
    <PressableScale
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: showingOriginal }}
      accessibilityHint={showingOriginal ? t("a.headline.originalShown") : t("a.headline.neutralShown")}
      haptic="tap"
      onPress={() => {
        onToggle();
        track("original_headline_toggle", { to: showingOriginal ? "neutral" : "original" });
        AccessibilityInfo.announceForAccessibility(
          showingOriginal ? t("a.headline.neutralShown") : t("a.headline.originalShown"),
        );
      }}
      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      style={[
        styles.toggle,
        {
          borderColor: colors.border,
          borderRadius: radii.pill,
          backgroundColor: showingOriginal ? colors.brandSoft : "transparent",
        },
      ]}
    >
      <Icon name="Languages" size={14} color={showingOriginal ? "brandSoftText" : "text2"} />
      <AppText variant="caption" color={showingOriginal ? "brandSoftText" : "text2"}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, alignItems: "flex-start", alignSelf: "stretch" },
  toggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderWidth: 1,
  },
});
