import { StyleSheet, View } from "react-native";
import { AppText, Button, Icon, type IconName, Sheet } from "@/components";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

const POINTS: { icon: IconName; key: "push.primer.p1" | "push.primer.p2" | "push.primer.p3" }[] = [
  { icon: "BellRing", key: "push.primer.p1" },
  { icon: "BellOff", key: "push.primer.p2" },
  { icon: "Bookmark", key: "push.primer.p3" },
];

/**
 * Permission primer: shown right before the system dialog, at the moment the person turns a notification on
 * (never on first launch), so the "Allow" tap is informed. One primary action, one quiet way out.
 */
export function PushPrimer({
  visible,
  maxPerDay,
  busy,
  onAllow,
  onLater,
}: {
  visible: boolean;
  maxPerDay: number;
  busy?: boolean;
  onAllow: () => void;
  onLater: () => void;
}) {
  const t = useT();
  const { colors } = useTheme();
  return (
    <Sheet
      visible={visible}
      onClose={onLater}
      footer={
        <View style={styles.footer}>
          <Button label={t("push.primer.allow")} onPress={onAllow} loading={busy} />
          <Button variant="ghost" label={t("push.primer.later")} onPress={onLater} />
        </View>
      }
    >
      <View style={styles.body}>
        <View style={[styles.badge, { backgroundColor: colors.brandSoft }]}>
          <Icon name="BellRing" size={28} color="brandSoftText" />
        </View>
        <AppText variant="cardHero" accessibilityRole="header">
          {t("push.primer.title")}
        </AppText>
        <AppText variant="bodyLg" color="text2">
          {t("push.primer.body", { count: maxPerDay })}
        </AppText>
        <View style={styles.points}>
          {POINTS.map((p) => (
            <View key={p.key} style={styles.point}>
              <Icon name={p.icon} size={20} color="brand" />
              <AppText variant="body" style={styles.flex}>
                {t(p.key)}
              </AppText>
            </View>
          ))}
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12, paddingBottom: 8 },
  badge: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  points: { gap: 12, marginTop: 8 },
  point: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 32 },
  flex: { flex: 1 },
  footer: { gap: 4 },
});
