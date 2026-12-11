import type { AskResponse } from "@ada/shared";
import { ApiError, brand } from "@ada/shared";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from "react-native";
import {
  AiLabel,
  AppText,
  Button,
  Chip,
  Divider,
  Icon,
  PressableScale,
  ScreenTopBar,
  Sheet,
  useGutter,
} from "@/components";
import { api, track, usePrefs } from "@/data";
import { FKEYS } from "@/features/common/keys";
import { useNav } from "@/features/common/nav";
import { ReportSheet } from "@/features/story/ReportSheet";
import { type FKey, useT } from "@/features/strings";
import { readJson, writeJson } from "@/lib/storage";
import { useTheme } from "@/theme";

const MAX = 280;

/** 'Haberlere Sor': grounded Q&A with the first-use consent sheet (Apple 5.1.2(i)), refusal states and citations. */
export default function AskScreen({ initial }: { initial?: string }) {
  const t = useT();
  const { colors, radii, text } = useTheme();
  const gutter = useGutter();
  const nav = useNav();
  const { prefs } = usePrefs();
  const [q, setQ] = useState(initial ?? "");
  const [consent, setConsent] = useState<boolean | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AskResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState(false);

  useEffect(() => {
    readJson<boolean>(FKEYS.askConsent, false).then(setConsent);
  }, []);

  const submit = async (agreed = consent) => {
    const question = q.trim();
    if (question.length < 3 || busy) return;
    if (!agreed) {
      setConsentOpen(true);
      return;
    }
    setBusy(true);
    setError(null);
    setRes(null);
    try {
      const r = await api.ask({
        question,
        region: prefs.region,
        district: prefs.district ?? undefined,
        locale: t.locale === "tr" ? "tr" : "en",
        consent: true,
      });
      track("ask_submit", { state: r.state });
      setRes(r);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 429 ? t("ask.rate") : t("ask.error"));
    } finally {
      setBusy(false);
    }
  };

  const accept = async () => {
    await writeJson(FKEYS.askConsent, true);
    setConsent(true);
    setConsentOpen(false);
    void submit(true);
  };

  const suggestions: FKey[] = ["ask.suggest1", "ask.suggest2", "ask.suggest3"];
  return (
    <KeyboardAvoidingView
      style={[styles.flex, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScreenTopBar title={t("ask.title")} onBack={nav.back} />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
        keyboardShouldPersistTaps="handled"
      >
        <AppText variant="bodySm" color="text2">
          {t("ask.intro", { brand: brand.name })}
        </AppText>
        <View
          style={[
            styles.field,
            { backgroundColor: colors.surface, borderColor: colors.borderStrong, borderRadius: radii.lg },
          ]}
        >
          <TextInput
            value={q}
            onChangeText={(v) => setQ(v.slice(0, MAX))}
            placeholder={t("ask.placeholder")}
            placeholderTextColor={colors.text3}
            multiline
            returnKeyType="send"
            blurOnSubmit
            onSubmitEditing={() => void submit()}
            accessibilityLabel={t("ask.title")}
            style={[text("bodyLg"), styles.input, { color: colors.text1 }]}
          />
          <View style={styles.fieldFoot}>
            <AppText variant="caption" color="text3">
              {t("ask.charCount", { count: q.length, max: MAX })}
            </AppText>
            <Button
              label={t("ask.send")}
              icon="Sparkles"
              onPress={() => void submit()}
              loading={busy}
              disabled={q.trim().length < 3}
            />
          </View>
        </View>
        {!res && !busy ? (
          <View style={styles.chips}>
            {suggestions.map((k) => (
              <Chip key={k} label={t(k)} onPress={() => setQ(t(k))} />
            ))}
          </View>
        ) : null}
        {busy ? (
          <AppText variant="body" color="text2" accessibilityLiveRegion="polite">
            {t("ask.thinking")}…
          </AppText>
        ) : null}
        {error ? (
          <AppText variant="body" color="breaking" accessibilityLiveRegion="polite">
            {error}
          </AppText>
        ) : null}
        {res ? (
          <View
            style={[
              styles.answer,
              {
                backgroundColor: res.state === "answered" ? colors.brandSoft : colors.bgSunken,
                borderRadius: radii.lg,
              },
            ]}
            accessibilityLiveRegion="polite"
          >
            <AiLabel label={res.label} />
            <AppText variant="bodyLg" color={res.state === "answered" ? "brandSoftText" : "text2"}>
              {res.state === "answered" && res.answer
                ? res.answer
                : t(`ask.refused.${res.refusal ?? "thin_evidence"}` as FKey)}
            </AppText>
            {res.pointer ? (
              <AppText variant="bodySm" color="text2">
                {res.pointer}
              </AppText>
            ) : null}
            {res.citations.length > 0 ? (
              <>
                <Divider />
                <AppText variant="overline" color="text3" accessibilityRole="header">
                  {t("ask.citations")}
                </AppText>
                {res.citations.map((c) => (
                  <PressableScale
                    key={c.storyShortId}
                    accessibilityRole="link"
                    accessibilityLabel={`${c.headline}. ${c.sourceName}`}
                    onPress={() =>
                      nav.router.push({
                        pathname: "/story/[ref]",
                        params: { ref: c.path.split("/").pop() ?? c.storyShortId },
                      })
                    }
                    style={styles.cite}
                  >
                    <View style={styles.flex}>
                      <AppText variant="label" numberOfLines={2}>
                        {c.headline}
                      </AppText>
                      <AppText variant="caption" color="text3">
                        {c.sourceName}
                      </AppText>
                    </View>
                    <Icon name="ChevronRight" size={18} color="text3" directional />
                  </PressableScale>
                ))}
              </>
            ) : null}
            <Button
              variant="ghost"
              icon="Flag"
              label={t("ask.reportAnswer")}
              onPress={() => setReport(true)}
            />
          </View>
        ) : null}
      </ScrollView>
      <Sheet
        visible={consentOpen}
        onClose={() => setConsentOpen(false)}
        title={t("ask.consentTitle")}
        footer={
          <View style={styles.footer}>
            <Button label={t("ask.consentAccept")} onPress={() => void accept()} block />
            <Button
              variant="ghost"
              label={t("ask.consentDecline")}
              onPress={() => setConsentOpen(false)}
              block
            />
          </View>
        }
      >
        <AppText variant="body" color="text2">
          {t("ask.consentBody")}
        </AppText>
      </Sheet>
      <ReportSheet
        target={{ targetKind: "ask_answer", aiKind: "ask" }}
        visible={report}
        onClose={() => setReport(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { gap: 16, paddingBottom: 48, paddingTop: 8 },
  field: { borderWidth: 1, padding: 12, gap: 8 },
  input: { minHeight: 72, maxHeight: 160, textAlignVertical: "top" },
  fieldFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  answer: { padding: 16, gap: 12 },
  cite: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, minHeight: 48 },
  footer: { gap: 8 },
});
