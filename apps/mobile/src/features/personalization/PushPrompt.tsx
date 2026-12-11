import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Button, Icon, useToast } from "@/components";
import { useFollows, useSaved } from "@/data";
import { usePT } from "@/features/catalog/strings";
import { FKEYS } from "@/features/common/keys";
import { enablePush, pushPermission, pushSupported } from "@/features/push/push";
import { readJson, writeJson } from "@/lib/storage";
import { useTheme } from "@/theme";

const SNOOZE_KEY = "ada.p.push.snooze";
const SNOOZE_MS = 14 * 24 * 3600 * 1000;

/**
 * Push opt-in AFTER value was shown (the user follows or saved something), never in onboarding.
 * Asked once; "Şimdi değil" snoozes for 14 days. Native only.
 */
export function PushPrompt() {
  const t = usePT();
  const toast = useToast();
  const { colors, radii } = useTheme();
  const follows = useFollows().data;
  const saved = useSaved().data;
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const valueShown = (follows?.length ?? 0) > 0 || (saved?.length ?? 0) > 0;

  useEffect(() => {
    if (!pushSupported || !valueShown) return;
    let alive = true;
    void (async () => {
      const [asked, snooze, perm] = await Promise.all([
        readJson<boolean>(FKEYS.pushAsked, false),
        readJson<number>(SNOOZE_KEY, 0),
        pushPermission(),
      ]);
      if (alive && !asked && perm === "undetermined" && Date.now() > snooze) setShow(true);
    })();
    return () => {
      alive = false;
    };
  }, [valueShown]);

  if (!show) return null;
  return (
    <View style={[styles.box, { backgroundColor: colors.brandSoft, borderRadius: radii.lg }]}>
      <View style={styles.head}>
        <View style={[styles.badge, { backgroundColor: colors.brand }]}>
          <Icon name="BellRing" size={20} color="brandContrast" />
        </View>
        <View style={styles.flex}>
          <AppText variant="label" color="brandSoftText" accessibilityRole="header">
            {t("p.push.title")}
          </AppText>
          <AppText variant="bodySm" color="brandSoftText">
            {t("p.push.body")}
          </AppText>
        </View>
      </View>
      <View style={styles.actions}>
        <Button
          label={t("p.push.enable")}
          loading={busy}
          onPress={async () => {
            setBusy(true);
            const r = await enablePush((k) => t(k as never));
            setBusy(false);
            setShow(false);
            if (r === "denied" || r === "failed") toast.show({ message: t("p.off.failed") });
          }}
        />
        <Button
          variant="ghost"
          label={t("p.push.later")}
          onPress={() => {
            setShow(false);
            void writeJson(SNOOZE_KEY, Date.now() + SNOOZE_MS);
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 16, gap: 12 },
  head: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  actions: { flexDirection: "row", gap: 4, alignItems: "center" },
});
