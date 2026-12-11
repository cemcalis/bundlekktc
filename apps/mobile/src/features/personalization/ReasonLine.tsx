import type { StoryCard } from "@ada/shared";
import { StyleSheet, View } from "react-native";
import { AppText, Icon } from "@/components";

/** Reasons that mean "because of you" (the rest are editorial and would be noise on every card). */
const PERSONAL = new Set(["follow-source", "follow-topic", "follow-district", "follow-category", "affinity"]);

/** "Neden görüyorum": the server label is true by contract, so it is shown verbatim. */
export function ReasonLine({ reason }: { reason: StoryCard["reason"] }) {
  if (!reason || !PERSONAL.has(reason.kind)) return null;
  return (
    <View style={styles.row} accessible accessibilityLabel={reason.label}>
      <Icon name={reason.kind === "affinity" ? "Sparkles" : "Check"} size={13} color="brandSoftText" />
      <AppText variant="caption" color="brandSoftText" numberOfLines={1} style={styles.text}>
        {reason.label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  text: { flexShrink: 1 },
});
