import { StyleSheet, View } from "react-native";
import { AppText, Icon, type IconName, PressableScale } from "@/components";
import { usePT } from "@/features/catalog/strings";
import { useNav } from "@/features/common/nav";
import { useGames } from "@/features/games/core";
import { kisaHref, storeHref } from "@/features/reader/href";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

function Row({
  icon,
  title,
  hint,
  onPress,
}: {
  icon: IconName;
  title: string;
  hint: string;
  onPress: () => void;
}) {
  const { colors, radii } = useTheme();
  return (
    <PressableScale
      accessibilityRole="link"
      accessibilityLabel={`${title}. ${hint}`}
      onPress={onPress}
      style={[
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
      ]}
    >
      <View style={[styles.badge, { backgroundColor: colors.brandSoft }]}>
        <Icon name={icon} size={22} color="brandSoftText" />
      </View>
      <View style={styles.flex}>
        <AppText variant="label" numberOfLines={1}>
          {title}
        </AppText>
        <AppText variant="bodySm" color="text2" numberOfLines={2}>
          {hint}
        </AppText>
      </View>
      <Icon name="ChevronRight" size={18} color="text3" directional />
    </PressableScale>
  );
}

/** Two features that used to hide behind unlabeled header icons: Kısa (swipe cards) and the content store. */
export function ExploreShortcuts() {
  const t = useT();
  const pt = usePT();
  const nav = useNav();
  const { s } = useGames();
  return (
    <View style={styles.wrap}>
      <Row
        icon="Trophy"
        title={s.hubTitle}
        hint={t("discover.gamesHint")}
        onPress={() => nav.router.push("/games")}
      />
      <Row
        icon="Zap"
        title={pt("p.kisa.title")}
        hint={t("discover.kisaHint")}
        onPress={() => nav.router.push(kisaHref())}
      />
      <Row
        icon="Store"
        title={pt("p.store.title")}
        hint={t("discover.storeHint")}
        onPress={() => nav.router.push(storeHref())}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, minHeight: 68, borderWidth: 1 },
  badge: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
});
