import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Icon, PressableScale } from "@/components";
import { DigestCard } from "@/features/feed/DigestCard";
import { useTheme } from "@/theme";
import { BriefingSheet } from "./BriefingSheet";
import { useBriefing } from "./data";
import { useBT } from "./strings";

/**
 * Feed entry for "Günün Özeti": opens the glass sheet with per-story summaries and the audio player.
 * While there is no briefing (quiet hours, API down) the older digest card is shown instead, so the slot
 * never turns into an empty hole or a dead button.
 */
export function BriefingCard() {
  const t = useBT();
  const { colors, radii, shadow, isSenior } = useTheme();
  const [open, setOpen] = useState(false);
  const q = useBriefing(t.locale);
  const b = q.data;
  if (!b) return <DigestCard />;
  const minutes = Math.max(1, Math.round(b.estimatedSeconds / 60));
  const first = b.items[0]?.headline;
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${t("briefing.title")}. ${t("briefing.cardSub", { count: b.items.length, minutes })}. ${t("briefing.listen")}`}
        onPress={() => setOpen(true)}
        haptic="tap"
        style={[styles.card, { backgroundColor: colors.brand, borderRadius: radii.lg }, shadow(2)]}
      >
        <View style={styles.icon}>
          <View style={[StyleSheet.absoluteFill, styles.iconBg, { backgroundColor: colors.brandContrast }]} />
          <Icon name="Headphones" size={isSenior ? 28 : 22} color="brandContrast" />
        </View>
        <View style={styles.text}>
          <AppText variant="cardTitle" color="brandContrast" numberOfLines={1}>
            {t("briefing.title")}
          </AppText>
          <AppText variant="bodySm" color="brandContrast" numberOfLines={isSenior ? 2 : 1}>
            {first ?? t("briefing.cardSub", { count: b.items.length, minutes })}
          </AppText>
          <AppText variant="caption" color="brandContrast" style={styles.sub}>
            {t("briefing.cardSub", { count: b.items.length, minutes })}
          </AppText>
        </View>
        <View style={[styles.cta, { backgroundColor: colors.brandContrast, borderRadius: radii.pill }]}>
          <Icon name="Play" size={14} color="brand" fill />
          <AppText variant="labelSm" color="brand">
            {t("briefing.listen")}
          </AppText>
        </View>
      </PressableScale>
      <BriefingSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  iconBg: { borderRadius: 22, opacity: 0.16 },
  text: { flex: 1, gap: 2 },
  sub: { opacity: 0.85 },
  cta: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 14 },
});
