import { useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { AppText, Button, ScreenTopBar, useGutter } from "@/components";
import { useNav } from "@/features/common/nav";
import { pinSupported, requestPin, widgetStatus } from "@/features/widgets/native";
import { useTheme } from "@/theme";
import { type GKey, useG } from "./strings";
import { WidgetHowTo } from "./WidgetHowTo";

/**
 * Widget install guide (Settings -> Widgets and home screen, and where the prompts lead). iOS has no add-widget API, so
 * it is an animated four-step how-to; Android opens the system "add widget" dialog and falls back to the picker steps.
 */
export default function WidgetGuideScreen() {
  const g = useG();
  const nav = useNav();
  const { colors } = useTheme();
  const gutter = useGutter();
  const [tick, setTick] = useState(0);
  const android = Platform.OS === "android";
  const added = android && (widgetStatus()?.widgets ?? 0) > 0;
  const pin = (kind: "top" | "hub") => {
    requestPin(kind);
    setTimeout(() => setTick(tick + 1), 1500);
  };
  const steps = (keys: GKey[]) =>
    keys.map((k, i) => (
      <View key={k} style={styles.step}>
        <View style={[styles.num, { backgroundColor: colors.brandSoft }]}>
          <AppText
            variant="labelSm"
            color="brandSoftText"
            accessibilityLabel={g("growth.guide.step", { n: i + 1 })}
          >
            {i + 1}
          </AppText>
        </View>
        <AppText variant="body" style={styles.flex}>
          {g(k)}
        </AppText>
      </View>
    ));

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar title={g("growth.guide.title")} onBack={nav.back} />
      <ScrollView contentContainerStyle={[styles.body, { paddingHorizontal: gutter }]}>
        <AppText variant="body" color="text2">
          {g("growth.guide.intro")}
        </AppText>
        {android ? (
          <>
            <AppText variant="h2" accessibilityRole="header">
              {g("growth.guide.androidTitle")}
            </AppText>
            {added ? (
              <AppText variant="label" color="brand" accessibilityLiveRegion="polite">
                {g("growth.guide.added")}
              </AppText>
            ) : null}
            {steps(["growth.guide.android1", "growth.guide.android2", "growth.guide.android3"])}
            {pinSupported() ? (
              <View style={styles.buttons}>
                <Button block label={g("growth.guide.addNews")} icon="Newspaper" onPress={() => pin("top")} />
                <Button
                  block
                  variant="secondary"
                  label={g("growth.guide.addHub")}
                  onPress={() => pin("hub")}
                />
              </View>
            ) : null}
            <AppText variant="caption" color="text2">
              {g("growth.guide.androidHub")}
            </AppText>
          </>
        ) : (
          <>
            <AppText variant="h2" accessibilityRole="header">
              {g("growth.guide.iosTitle")}
            </AppText>
            <WidgetHowTo />
            {steps(["growth.guide.ios1", "growth.guide.ios2", "growth.guide.ios3", "growth.guide.ios4"])}
            <AppText variant="caption" color="text2">
              {g("growth.guide.iosLock")}
            </AppText>
          </>
        )}
        <Button block variant="secondary" label={g("growth.guide.done")} onPress={nav.back} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 14, paddingBottom: 48, paddingTop: 8 },
  step: { flexDirection: "row", alignItems: "center", gap: 12 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  buttons: { gap: 8 },
});
