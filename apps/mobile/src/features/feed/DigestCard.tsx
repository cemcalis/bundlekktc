import { StyleSheet, View } from "react-native";
import { AppText, Icon, PressableScale } from "@/components";
import { useDigest } from "@/data";
import { useNav } from "@/features/common/nav";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

/** 'Günün Özeti' entry on the feed. Hidden until the API has an edition. */
const ICON_BG = "rgba(255,255,255,0.16)"; // ada-allow-color
export function DigestCard() {
  const t = useT();
  const { colors, radii, shadow } = useTheme();
  const nav = useNav();
  const digest = useDigest();
  const d = digest.data;
  if (!d) return null;
  const minutes = Math.max(1, Math.round(d.estimatedSeconds / 60));
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${t("feed.digestTitle")}. ${t("feed.digestSubtitle", { count: d.items.length, minutes })}`}
      onPress={() => nav.router.push("/digest")}
      style={[styles.card, { backgroundColor: colors.brand, borderRadius: radii.lg }, shadow(2)]}
    >
      <View style={[styles.icon, { backgroundColor: ICON_BG }]}>
        <Icon name="Headphones" size={22} color="brandContrast" />
      </View>
      <View style={styles.text}>
        <AppText variant="h3" color="brandContrast" numberOfLines={1}>
          {d.title || t("feed.digestTitle")}
        </AppText>
        <AppText variant="bodySm" color="brandContrast" style={styles.sub}>
          {t("feed.digestSubtitle", { count: d.items.length, minutes })}
        </AppText>
      </View>
      <View style={[styles.cta, { backgroundColor: colors.brandContrast, borderRadius: radii.pill }]}>
        <Icon name="Play" size={14} color="brand" fill />
        <AppText variant="labelSm" color="brand">
          {t("feed.digestListen")}
        </AppText>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  text: { flex: 1, gap: 2 },
  sub: { opacity: 0.85 },
  cta: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 12 },
});
