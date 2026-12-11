import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { PressableScale } from "./Pressable";
import { Sheet } from "./Sheet";

export interface AiLabelProps {
  /** Server-localised label ("AI özeti", "AI başlık", "AI çevirisi"); defaults to the summary label. */
  label?: string;
  /** Shows "n kaynağa göre" next to the label. */
  sourceCount?: number;
  /** `static` renders a non-interactive chip (inside cards). */
  interactive?: boolean;
}

/**
 * "AI özeti" label. Tapping opens the explainer sheet (how it is made, grounding, source count) so
 * AI text is never presented as human writing.
 */
export function AiLabel({ label, sourceCount, interactive = true }: AiLabelProps) {
  const { colors, radii } = useTheme();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const text = label ?? t("ai.summaryLabel");
  const chip = (
    <View style={[styles.chip, { backgroundColor: colors.accentSoft, borderRadius: radii.pill }]}>
      <Icon name="Sparkles" size={14} color="accentText" />
      <AppText variant="labelSm" color="accentText">
        {text}
      </AppText>
      {sourceCount ? (
        <AppText variant="caption" color="accentText">
          {`· ${t("a.ai.basedOn", { count: sourceCount })}`}
        </AppText>
      ) : null}
    </View>
  );
  if (!interactive) return chip;
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${text}. ${t("a.ai.explainerTitle")}`}
        onPress={() => setOpen(true)}
        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
        style={styles.hit}
      >
        {chip}
      </PressableScale>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t("a.ai.explainerTitle")}>
        <AppText variant="body" color="text2">
          {t("ai.explainer")}
        </AppText>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    alignSelf: "flex-start",
  },
  hit: { alignSelf: "flex-start" },
});
