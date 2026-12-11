import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { AppText, Icon, PressableScale } from "@/components";
import { useIsOnline } from "@/data";
import { usePT } from "@/features/catalog/strings";
import { downloadsHref } from "@/features/reader/href";
import { useTheme } from "@/theme";
import { useOfflineUsage } from "./hooks";

/** Shown while offline and at least one story is downloaded: "Çevrimdışısın · N indirilmiş haber". */
export function OfflineDownloadsBanner() {
  const t = usePT();
  const router = useRouter();
  const online = useIsOnline();
  const { colors, radii } = useTheme();
  const usage = useOfflineUsage();
  const count = usage.data?.count ?? 0;
  if (online || count === 0) return null;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${t("p.off.bannerTitle")}. ${t("p.off.bannerBody", { count })}`}
      haptic="tap"
      onPress={() => router.push(downloadsHref())}
      style={[styles.box, { backgroundColor: colors.brandSoft, borderRadius: radii.lg }]}
    >
      <Icon name="WifiOff" size={20} color="brandSoftText" />
      <View style={styles.flex}>
        <AppText variant="label" color="brandSoftText">
          {t("p.off.bannerTitle")}
        </AppText>
        <AppText variant="caption" color="brandSoftText">
          {t("p.off.bannerBody", { count })}
        </AppText>
      </View>
      <AppText variant="labelSm" color="brandSoftText">
        {t("p.off.bannerCta")}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, minHeight: 56 },
});
