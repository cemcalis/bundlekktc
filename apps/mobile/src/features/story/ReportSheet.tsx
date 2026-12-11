import type { ReportCreate } from "@ada/shared";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { AppText, Button, Chip, Sheet, useToast } from "@/components";
import { api, track } from "@/data";
import { type FKey, useT } from "@/features/strings";
import { haptic } from "@/lib/haptics";
import { useTheme } from "@/theme";

const REASONS: ReportCreate["reason"][] = [
  "wrong_fact",
  "wrong_attribution",
  "biased",
  "offensive",
  "copyright",
  "other",
];

export interface ReportTarget {
  targetKind: ReportCreate["targetKind"];
  targetShortId?: string;
  aiKind?: ReportCreate["aiKind"];
}

/** 'Hatalı mı?' / 'Bildir': reason + optional note, no account needed, nothing personal sent. */
export function ReportSheet({
  target,
  visible,
  onClose,
}: {
  target: ReportTarget;
  visible: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const { colors, radii, text } = useTheme();
  const toast = useToast();
  const [reason, setReason] = useState<ReportCreate["reason"] | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!reason) return;
    setBusy(true);
    try {
      await api.report({ ...target, reason, note: note.trim() || undefined });
      track("report_ai", { kind: target.aiKind ?? target.targetKind, reason });
      haptic("success");
      toast.show({ message: t("story.reportThanks") });
      setReason(null);
      setNote("");
      onClose();
    } catch {
      toast.show({ message: t("story.reportFailed") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("story.reportTitle")}
      footer={<Button label={t("story.reportSend")} onPress={send} loading={busy} disabled={!reason} block />}
    >
      <View style={styles.body}>
        <AppText variant="bodySm" color="text2">
          {t("story.reportBody")}
        </AppText>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {REASONS.map((r) => (
            <Chip
              key={r}
              label={t(`story.reportReason.${r}` as FKey)}
              selected={reason === r}
              onPress={() => setReason(r)}
            />
          ))}
        </View>
        <TextInput
          value={note}
          onChangeText={(v) => setNote(v.slice(0, 500))}
          placeholder={t("story.reportNote")}
          placeholderTextColor={colors.text3}
          multiline
          maxLength={500}
          accessibilityLabel={t("story.reportNote")}
          style={[
            text("body"),
            styles.input,
            {
              color: colors.text1,
              backgroundColor: colors.bgSunken,
              borderColor: colors.border,
              borderRadius: radii.md,
            },
          ]}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 14, paddingBottom: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: { minHeight: 88, padding: 12, borderWidth: 1, textAlignVertical: "top" },
});
