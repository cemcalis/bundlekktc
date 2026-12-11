import { StyleSheet, View } from "react-native";
import { AppText, Button, Chip, Sheet } from "@/components";
import { usePT } from "@/features/catalog/strings";
import { READER_SIZES, type ReaderPrefs } from "./prefs";

/** Reader typography controls: size stepper, typeface, line spacing, paper. */
export function TypographySheet({
  visible,
  onClose,
  prefs,
  update,
}: {
  visible: boolean;
  onClose: () => void;
  prefs: ReaderPrefs;
  update: (p: Partial<ReaderPrefs>) => void;
}) {
  const t = usePT();
  return (
    <Sheet visible={visible} onClose={onClose} title={t("p.reader.typography")} maxHeightRatio={0.7}>
      <View style={styles.body}>
        <View style={styles.group}>
          <AppText variant="labelSm" color="text2">
            {t("p.reader.size")}
          </AppText>
          <View style={styles.row}>
            <Button
              variant="secondary"
              label="A−"
              accessibilityLabel={t("p.reader.smaller")}
              disabled={prefs.size <= 0}
              onPress={() => update({ size: prefs.size - 1 })}
            />
            <AppText variant="label" style={styles.value}>
              {READER_SIZES[prefs.size]}
            </AppText>
            <Button
              variant="secondary"
              label="A+"
              accessibilityLabel={t("p.reader.larger")}
              disabled={prefs.size >= READER_SIZES.length - 1}
              onPress={() => update({ size: prefs.size + 1 })}
            />
          </View>
        </View>
        <View style={styles.group}>
          <AppText variant="labelSm" color="text2">
            {t("p.reader.face")}
          </AppText>
          <View style={styles.row}>
            <Chip
              label={t("p.reader.serif")}
              selected={prefs.face === "serif"}
              onPress={() => update({ face: "serif" })}
            />
            <Chip
              label={t("p.reader.sans")}
              selected={prefs.face === "sans"}
              onPress={() => update({ face: "sans" })}
            />
          </View>
        </View>
        <View style={styles.group}>
          <AppText variant="labelSm" color="text2">
            {t("p.reader.leading")}
          </AppText>
          <View style={styles.row}>
            {([0, 1, 2] as const).map((i) => (
              <Chip
                key={i}
                label={t(`p.reader.leading${i}` as "p.reader.leading0")}
                selected={prefs.leading === i}
                onPress={() => update({ leading: i })}
              />
            ))}
          </View>
        </View>
        <View style={styles.group}>
          <AppText variant="labelSm" color="text2">
            {t("p.reader.paper")}
          </AppText>
          <View style={styles.row}>
            <Chip
              label={t("p.reader.paperAuto")}
              selected={prefs.paper === "auto"}
              onPress={() => update({ paper: "auto" })}
            />
            <Chip
              label={t("p.reader.paperSepia")}
              selected={prefs.paper === "sepia"}
              onPress={() => update({ paper: "sepia" })}
            />
          </View>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 20, paddingBottom: 8 },
  group: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  value: { minWidth: 40, textAlign: "center" },
});
