import { DISTRICTS, placeName } from "@ada/shared";
import { StyleSheet, View } from "react-native";
import { Chip, Sheet } from "@/components";
import { track, usePrefs } from "@/data";
import { useT } from "@/features/strings";

export const districtLabel = (id: string | null | undefined, lang: string) => {
  const d = DISTRICTS.find((x) => x.id === id);
  return d ? placeName(lang, d) : "";
};

/** District picker for Rehber widgets; writes the shared `prefs.district`. */
export function DistrictSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const { prefs, setPref } = usePrefs();
  return (
    <Sheet visible={visible} onClose={onClose} title={t("district.select")}>
      <View style={styles.row}>
        {DISTRICTS.filter((d) => d.kind === "district").map((d) => (
          <Chip
            key={d.id}
            label={placeName(t.locale, d)}
            selected={(prefs.district ?? "lefkosa") === d.id}
            onPress={() => {
              setPref("district", d.id);
              track("district_set", { district: d.id });
              onClose();
            }}
          />
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingBottom: 12 },
});
