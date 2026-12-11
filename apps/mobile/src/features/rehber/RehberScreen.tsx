import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  AppText,
  GlassScene,
  GlassSurface,
  Icon,
  type IconName,
  PressableScale,
  Screen,
  ScreenHeader,
  WidgetGlassProvider,
} from "@/components";
import { track, usePrefs } from "@/data";
import { DistrictSheet, districtLabel } from "@/features/common/DistrictSheet";
import { useNav } from "@/features/common/nav";
import { type FKey, useT } from "@/features/strings";
import { useLayoutClass, useTheme } from "@/theme";
import { PharmacyAnswer } from "./PharmacyAnswer";
import { FxWidget, HolidayWidget, PrayerWidget, WeatherWidget } from "./widgets";

const TILES: { kind: string; icon: IconName; key: FKey }[] = [
  { kind: "emergency", icon: "Siren", key: "rehber.emergency" },
  { kind: "outages", icon: "PlugZap", key: "rehber.outages" },
  { kind: "gold", icon: "Coins", key: "rehber.gold" },
];

/** Rehber hub: weather, FX + gold, prayer times, holidays and the tiles for the detail screens. */
export default function RehberScreen() {
  const t = useT();
  const { colors, radii } = useTheme();
  const nav = useNav();
  const { isTablet } = useLayoutClass();
  const { prefs } = usePrefs();
  const [pick, setPick] = useState(false);
  const district = prefs.district ?? "lefkosa";
  useEffect(() => track("rehber_open"), []);
  const col = isTablet ? styles.half : styles.full;
  return (
    <GlassScene>
      <WidgetGlassProvider>
        <Screen glassTitle={t("tab.rehber")} transparent>
          <ScreenHeader
            title={t("tab.rehber")}
            subtitle={t("rehber.intro")}
            trailing={
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`${t("rehber.changeDistrict")}: ${districtLabel(district, t.locale)}`}
                haptic="tap"
                onPress={() => setPick(true)}
                style={[styles.pill, { backgroundColor: colors.brandSoft }]}
              >
                <Icon name="MapPinned" size={16} color="brandSoftText" />
                <AppText variant="labelSm" color="brandSoftText">
                  {districtLabel(district, t.locale)}
                </AppText>
              </PressableScale>
            }
          />
          <PharmacyAnswer
            district={district}
            districtName={districtLabel(district, t.locale)}
            onAll={() => nav.service("pharmacies")}
          />
          <View style={styles.grid}>
            <View style={col}>
              <WeatherWidget district={district} onPress={() => nav.service("weather")} />
            </View>
            <View style={col}>
              <FxWidget onPress={() => nav.service("fx")} />
            </View>
            <View style={col}>
              <PrayerWidget district={district} onPress={() => nav.service("prayer")} />
            </View>
            <View style={col}>
              <HolidayWidget onPress={() => nav.service("holidays")} />
            </View>
          </View>
          <View style={styles.tiles}>
            {TILES.map((tile) => (
              <PressableScale
                key={tile.kind}
                accessibilityRole="button"
                accessibilityLabel={t(tile.key)}
                onPress={() => nav.service(tile.kind)}
                style={styles.tileWrap}
              >
                <GlassSurface material="lite" interactive={false} radius={radii.lg} style={styles.tile}>
                  <Icon name={tile.icon} size={22} color="brand" />
                  <AppText variant="label" numberOfLines={2}>
                    {t(tile.key)}
                  </AppText>
                </GlassSurface>
              </PressableScale>
            ))}
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t("rehber.digestTile")}
              onPress={() => nav.router.push("/digest")}
              style={[
                styles.tileWrap,
                styles.tile,
                { backgroundColor: colors.brand, borderColor: colors.brand, borderRadius: radii.lg },
              ]}
            >
              <Icon name="Headphones" size={22} color="brandContrast" />
              <AppText variant="label" color="brandContrast" numberOfLines={2}>
                {t("rehber.digestTile")}
              </AppText>
            </PressableScale>
          </View>
          <DistrictSheet visible={pick} onClose={() => setPick(false)} />
        </Screen>
      </WidgetGlassProvider>
    </GlassScene>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  full: { width: "100%" },
  half: { flexGrow: 1, flexBasis: "47%" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tileWrap: { flexGrow: 1, flexBasis: "45%", minWidth: 140 },
  tile: { flexGrow: 1, minHeight: 88, padding: 14, gap: 10 },
});
