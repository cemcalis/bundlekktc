import { StyleSheet, View } from "react-native";
import { AppText, Icon, type IconName } from "@/components";
import { useTheme } from "@/theme";
import type { LabelKind } from "./labels";
import { useRH } from "./strings";

const ICON: Record<LabelKind, IconName> = { mostRead: "TrendingUp", forYou: "Sparkles", featured: "Star" };

/** Small honest label on a card: "En çok okunan", "Senin için", "Öne çıkan" (rules in labels.ts). */
export function LabelBadge({ kind }: { kind: LabelKind }) {
  const { colors, radii } = useTheme();
  const rh = useRH();
  const text = rh(`rh.label.${kind}` as const);
  return (
    <View
      accessible
      accessibilityLabel={text}
      style={[styles.pill, { backgroundColor: colors.brandSoft, borderRadius: radii.pill }]}
    >
      <Icon name={ICON[kind]} size={12} color="brandSoftText" fill={kind === "featured"} />
      <AppText variant="overline" color="brandSoftText" numberOfLines={1}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
    marginStart: 8,
    flexShrink: 1,
  },
});
