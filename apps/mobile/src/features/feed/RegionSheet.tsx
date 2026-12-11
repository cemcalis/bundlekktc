import { DISTRICTS, REGIONS, type Region, placeName } from "@ada/shared";
import { StyleSheet, View } from "react-native";
import { AppText, Chip, Sheet } from "@/components";
import { track, usePrefs } from "@/data";
import { useT } from "@/features/strings";

/** Region switcher (Kıbrıs / Türkiye / Dünya) plus the KKTC district chooser. */
export function RegionSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const { prefs, setPref } = usePrefs();
  const districts = DISTRICTS.filter((d) => d.kind === "district");
  const regionKey = (r: Region) => `feed.region.${r}` as const;
  return (
    <Sheet visible={visible} onClose={onClose} title={t("feed.regionTitle")}>
      <View style={styles.body}>
        <AppText variant="bodySm" color="text2">
          {t("feed.regionHint")}
        </AppText>
        <View style={styles.row} accessibilityRole="radiogroup">
          {REGIONS.map((r) => (
            <Chip
              key={r}
              label={t(regionKey(r))}
              selected={prefs.region === r}
              onPress={() => {
                setPref("region", r);
                if (r !== "kktc") setPref("district", null);
              }}
            />
          ))}
        </View>
        {prefs.region === "kktc" ? (
          <>
            <AppText variant="overline" color="text3" accessibilityRole="header">
              {t("feed.districtTitle")}
            </AppText>
            <View style={styles.row}>
              <Chip
                label={t("feed.districtAll")}
                selected={prefs.district === null}
                onPress={() => setPref("district", null)}
              />
              {districts.map((d) => (
                <Chip
                  key={d.id}
                  label={placeName(t.locale, d)}
                  selected={prefs.district === d.id}
                  onPress={() => {
                    setPref("district", d.id);
                    track("district_set", { district: d.id });
                  }}
                />
              ))}
            </View>
          </>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14, paddingBottom: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
