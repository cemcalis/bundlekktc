import { StyleSheet, View } from "react-native";
import { AppText, Button, GlassSurface, Icon, PressableScale, ShimmerProvider, Skeleton } from "@/components";
import { useService } from "@/data";
import { openExternal } from "@/features/share/share-actions";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";
import { mapsUrl, telUrl, titleCase } from "./helpers";

/**
 * The answer to "which pharmacy is open today?" at the top of Rehber: name, street, one-tap call
 * and directions. No second screen needed; the full list stays one tap away.
 */
export function PharmacyAnswer({
  district,
  districtName,
  onAll,
}: {
  district: string;
  districtName: string;
  onAll: () => void;
}) {
  const t = useT();
  const { radii } = useTheme();
  const p = useService("pharmacies", { district });
  const items = p.data?.items ?? [];
  const first = items[0];
  const rest = items.length - 1;
  return (
    <GlassSurface material="solid" interactive={false} radius={radii.xl} style={styles.card}>
      <View style={styles.head}>
        <Icon name="Cross" size={18} color="brand" />
        <AppText variant="label" color="text2" style={styles.flex} numberOfLines={1}>
          {t("rehber.pharmacyToday", { name: districtName })}
        </AppText>
      </View>
      {!p.data ? (
        <ShimmerProvider>
          <View style={styles.wait}>
            <Skeleton width="70%" height={26} />
            <Skeleton width="90%" height={16} />
          </View>
        </ShimmerProvider>
      ) : first ? (
        <>
          <View style={styles.text}>
            <AppText variant="h2" numberOfLines={2}>
              {titleCase(first.name, t.locale)}
            </AppText>
            <AppText variant="bodyLg" color="text2" numberOfLines={3}>
              {first.address}
            </AppText>
            {first.from && first.to ? (
              <AppText variant="bodySm" color="text3">
                {t("rehber.pharmacyDuty", { from: t.clock(first.from), to: t.clock(first.to) })}
              </AppText>
            ) : null}
          </View>
          <View style={styles.actions}>
            {first.phone ? (
              <View style={styles.flex}>
                <Button
                  block
                  icon="Phone"
                  label={t("f.call")}
                  accessibilityLabel={`${t("f.call")}: ${first.name}`}
                  onPress={() => void openExternal(telUrl(first.phone ?? ""))}
                />
              </View>
            ) : null}
            <View style={styles.flex}>
              <Button
                block
                variant={first.phone ? "secondary" : "primary"}
                icon="Navigation"
                label={t("f.directions")}
                accessibilityLabel={`${t("f.directions")}: ${first.name}`}
                onPress={() =>
                  void openExternal(mapsUrl(first.lat, first.lon, `${first.name} ${first.address}`))
                }
              />
            </View>
          </View>
          <PressableScale accessibilityRole="button" onPress={onAll} style={styles.more}>
            <AppText variant="label" color="brand">
              {rest > 0 ? t("rehber.pharmacyMore", { count: t.number(rest) }) : t("rehber.pharmacyList")}
            </AppText>
            <Icon name="ChevronRight" size={16} color="brand" directional />
          </PressableScale>
        </>
      ) : (
        <>
          <AppText variant="bodyLg" color="text2">
            {t("rehber.pharmacyEmpty")}
          </AppText>
          <Button variant="secondary" label={t("rehber.pharmacyList")} onPress={onAll} />
        </>
      )}
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  flex: { flex: 1 },
  wait: { gap: 10 },
  text: { gap: 4 },
  actions: { flexDirection: "row", gap: 12 },
  more: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start" },
});
