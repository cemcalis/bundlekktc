import { deviceLocale } from "@/i18n";
import { brand, DISTRICTS, LANGUAGE_HINT, LOCALES, REGIONS, type Region, placeName } from "@ada/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Alert, Share, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Chip,
  PressableScale,
  Screen,
  ScreenHeader,
  Segmented,
  Ticker,
  useToast,
} from "@/components";
import {
  api,
  forgetDevice,
  resetAnalyticsId,
  setAnalyticsEnabled,
  useFollows,
  useHistory,
  useMutes,
  usePrefs,
  useSaved,
  useToggleMute,
} from "@/data";
import { usePT } from "@/features/catalog/strings";
import { FKEYS } from "@/features/common/keys";
import { useNav } from "@/features/common/nav";
import { openWeb } from "@/features/common/outbound";
import { useG } from "@/features/growth/strings";
import { downloadsHref, storeHref } from "@/features/reader/href";
import { useT } from "@/features/strings";
import { APP_VERSION, SITE_URL } from "@/lib/env";
import { readJson, writeJson } from "@/lib/storage";
import { type ThemeMode, useTheme } from "@/theme";
import { EasyModeGroup } from "./EasyMode";
import { NotificationsSection } from "./notifications";
import { useST } from "./senior-strings";
import { Block, Group, NavRow, SwitchRow } from "./ui";

const LEGAL = [
  { key: "settings.about.privacy", path: "gizlilik", icon: "ShieldCheck" },
  { key: "settings.about.terms", path: "kullanim-kosullari", icon: "FileText" },
  { key: "settings.about.imprint", path: "kunye", icon: "Info" },
  { key: "settings.about.company", path: "hakkimizda", icon: "Info" },
  { key: "settings.about.contact", path: "iletisim", icon: "Mail" },
  { key: "settings.about.advertise", path: "reklam", icon: "Megaphone" },
  { key: "settings.about.corrections", path: "duzeltmeler", icon: "Flag" },
  { key: "settings.about.publisher", path: "yayinci-basvuru", icon: "Megaphone" },
  { key: "settings.about.aiHow", path: "yapay-zeka", icon: "Sparkles" },
] as const;

function StatTile({ value, label, onPress }: { value: number; label: string; onPress: () => void }) {
  const { colors, radii } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={[
        styles.stat,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
      ]}
    >
      <Ticker value={value} variant="numberLg" />
      <AppText variant="caption" color="text2" numberOfLines={1}>
        {label}
      </AppText>
    </PressableScale>
  );
}

/** Ben: profile shortcuts, appearance, language, reading, region, notifications, data, mutes, privacy, about. */
export default function SettingsScreen() {
  const t = useT();
  const g = useG();
  const pt = usePT();
  const nav = useNav();
  const toast = useToast();
  const qc = useQueryClient();
  const { mode, setMode, isSenior } = useTheme();
  const st = useST();
  const [more, setMore] = useState(false);
  const { prefs, setPref } = usePrefs();
  const saved = useSaved();
  const follows = useFollows();
  const history = useHistory();
  const mutes = useMutes();
  const toggleMute = useToggleMute();
  const [dataSaver, setDataSaver] = useState(false);
  const [busy, setBusy] = useState(false);
  const lang = t.locale === "tr" ? "tr" : "en";

  useEffect(() => {
    void readJson<boolean>(FKEYS.dataSaver, false).then(setDataSaver);
  }, []);

  const themeItems: { key: ThemeMode; label: string }[] = [
    { key: "system", label: t("settings.theme.system") },
    { key: "light", label: t("settings.theme.light") },
    { key: "dark", label: t("settings.theme.dark") },
    { key: "auto", label: t("settings.theme.auto") },
  ];

  const pickLocale = (p: "auto" | (typeof LOCALES)[number]["code"]) => {
    const dirOf = (c: string) => LOCALES.find((l) => l.code === c)?.dir ?? "ltr";
    const nextDir = p === "auto" ? dirOf(deviceLocale()) : dirOf(p);
    t.setLocale(p);
    if (nextDir !== dirOf(t.locale))
      Alert.alert(t("settings.restartTitle"), t("settings.restartBody"), [{ text: t("action.done") }]);
  };

  const onExport = async () => {
    setBusy(true);
    try {
      const data = await api.devices.export();
      await Share.share({ message: JSON.stringify(data, null, 2), title: t("settings.privacy.export") });
    } catch {
      toast.show({ message: t("settings.privacy.exportEmpty") });
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    setBusy(true);
    try {
      await api.devices.remove().catch(() => undefined);
      await forgetDevice();
      const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith("ada."));
      await AsyncStorage.multiRemove(keys);
      qc.clear();
      toast.show({ message: t("settings.privacy.deleted") });
    } catch {
      toast.show({ message: t("settings.privacy.deleteFailed") });
    } finally {
      setBusy(false);
    }
  };
  // Kolay mod: plain-language confirm ("Evet, sil" / "Vazgeç"), Cancel first and safest.
  const onDelete = () =>
    isSenior
      ? Alert.alert(st("senior.delete.title"), st("senior.delete.body"), [
          { text: st("senior.confirm.cancel"), style: "cancel" },
          { text: st("senior.delete.yes"), style: "destructive", onPress: () => void doDelete() },
        ])
      : Alert.alert(t("settings.privacy.deleteTitle"), t("settings.privacy.deleteBody"), [
          { text: t("action.cancel"), style: "cancel" },
          { text: t("settings.privacy.deleteConfirm"), style: "destructive", onPress: () => void doDelete() },
        ]);

  // Kolay mod keeps the first screen short: language, theme, region, notifications; the rest sits behind one button.
  const adv = !isSenior || more;
  const districts = DISTRICTS.filter((d) => d.kind === "district");

  return (
    <Screen glassTitle={t("settings.title")} contentStyle={styles.content}>
      <ScreenHeader
        title={t("settings.title")}
        subtitle={t("settings.about.version", { version: APP_VERSION })}
      />

      <View style={styles.stats}>
        <StatTile
          value={follows.data?.length ?? 0}
          label={t("settings.stats.following")}
          onPress={() => nav.router.push("/following")}
        />
        <StatTile
          value={saved.data?.length ?? 0}
          label={t("settings.stats.saved")}
          onPress={() => nav.router.push("/saved")}
        />
        <StatTile
          value={history.data?.length ?? 0}
          label={t("settings.stats.history")}
          onPress={() => nav.router.push("/history")}
        />
      </View>

      <EasyModeGroup />

      {adv ? (
        <Group title={t("settings.section.explore")}>
          <NavRow
            first
            icon="Users"
            label={t("settings.explore.invite")}
            onPress={() =>
              void Share.share({
                message: t("settings.invite.message", { name: brand.name, url: SITE_URL }),
              }).catch(() => undefined)
            }
          />
          <NavRow
            icon="Trophy"
            label={t("settings.explore.games")}
            onPress={() => nav.router.push("/games")}
          />
          <NavRow
            icon="Headphones"
            label={t("settings.explore.digest")}
            onPress={() => nav.router.push("/digest")}
          />
          <NavRow icon="Sparkles" label={t("settings.explore.ask")} onPress={() => nav.router.push("/ask")} />
          <NavRow
            icon="Newspaper"
            label={t("widgets.settingsRow")}
            onPress={() => nav.router.push("/haber-merkezi" as never)}
          />
          <NavRow
            icon="UserRound"
            label={g("growth.acc.settingsRow")}
            onPress={() => nav.router.push("/account" as never)}
          />
          <NavRow
            icon="LayoutGrid"
            label={g("growth.guide.settingsRow")}
            onPress={() => nav.router.push("/widget-guide" as never)}
          />
          <NavRow
            icon="Store"
            label={t("settings.explore.store")}
            onPress={() => nav.router.push(storeHref())}
          />
          <NavRow
            icon="SlidersHorizontal"
            label={t("settings.explore.interests")}
            onPress={() => nav.router.push("/onboarding")}
          />
          <NavRow
            icon="Globe"
            label={t("settings.explore.global")}
            external
            onPress={() => void openWeb(`${SITE_URL}/en?region=world`)}
          />
        </Group>
      ) : null}

      <Group title={t("settings.section.appearance")}>
        <Block first>
          <AppText variant="label" color="text2">
            {t("settings.theme")}
          </AppText>
          <Segmented
            items={themeItems}
            value={mode}
            onChange={setMode}
            accessibilityLabel={t("settings.theme")}
          />
          {mode === "auto" ? (
            <AppText variant="caption" color="text3">
              {t("settings.autoHint")}
            </AppText>
          ) : null}
        </Block>
        <Block>
          <AppText variant="label" color="text2">
            {t("settings.language")}
          </AppText>
          <View style={styles.chips}>
            <Chip
              label={t("settings.language.auto")}
              selected={t.preference === "auto"}
              onPress={() => pickLocale("auto")}
            />
            {LOCALES.map((l) => (
              <Chip
                key={l.code}
                label={l.complete ? l.nativeName : `${l.nativeName} · ${LANGUAGE_HINT[l.code].ai}`}
                selected={t.preference === l.code}
                onPress={() => pickLocale(l.code)}
              />
            ))}
          </View>
        </Block>
      </Group>

      <Group title={t("settings.section.reading")}>
        {isSenior ? null : (
          <Block first>
            <AppText variant="label" color="text2">
              {t("settings.textSize")}
            </AppText>
            <Segmented
              items={[0, 1, 2, 3].map((i) => ({
                key: String(i),
                label: t(`settings.size.${i}` as "settings.size.0"),
              }))}
              value={String(prefs.textSize)}
              onChange={(v) => setPref("textSize", Number(v))}
              accessibilityLabel={t("settings.textSize")}
            />
            <AppText variant="body" style={styles.sample}>
              {t("settings.textSizeSample")}
            </AppText>
            <AppText variant="caption" color="text3">
              {t("settings.textSizeHint")}
            </AppText>
          </Block>
        )}
        <Block>
          <AppText variant="label" color="text2">
            {t("settings.headlines")}
          </AppText>
          <Segmented
            items={[
              { key: "neutral", label: t("settings.headlines.neutral") },
              { key: "original", label: t("settings.headlines.original") },
            ]}
            value={prefs.headlineMode}
            onChange={(v) => setPref("headlineMode", v)}
            accessibilityLabel={t("settings.headlines")}
          />
        </Block>
        <SwitchRow
          label={t("settings.haptics")}
          value={prefs.haptics}
          onChange={(v) => setPref("haptics", v)}
        />
      </Group>

      <Group title={t("settings.section.region")}>
        <Block first>
          <AppText variant="label" color="text2">
            {t("settings.region")}
          </AppText>
          <View style={styles.chips}>
            {REGIONS.map((r: Region) => (
              <Chip
                key={r}
                label={t(`feed.region.${r}` as "feed.region.kktc")}
                selected={prefs.region === r}
                onPress={() => setPref("region", r)}
              />
            ))}
          </View>
        </Block>
        <Block>
          <AppText variant="label" color="text2">
            {t("settings.district")}
          </AppText>
          <View style={styles.chips}>
            {districts.map((d) => (
              <Chip
                key={d.id}
                label={placeName(t.locale, d)}
                selected={(prefs.district ?? "lefkosa") === d.id}
                onPress={() => setPref("district", d.id)}
              />
            ))}
          </View>
        </Block>
      </Group>

      <NotificationsSection />

      {adv ? (
        <Group title={t("settings.section.data")}>
          <SwitchRow
            first
            label={t("settings.dataSaver")}
            hint={t("settings.dataSaverHint")}
            value={dataSaver}
            onChange={(v) => {
              setDataSaver(v);
              void writeJson(FKEYS.dataSaver, v);
            }}
          />
          <Block>
            <AppText variant="body">{t("settings.offline")}</AppText>
            <AppText variant="caption" color="text3">
              {t("settings.offlineHint")}
            </AppText>
            <AppText variant="caption" color="text2">
              {t("settings.offlineSaved", { count: saved.data?.length ?? 0 })}
            </AppText>
          </Block>
          <NavRow
            icon="Download"
            label={pt("p.off.title")}
            hint={pt("p.off.subtitle")}
            onPress={() => nav.router.push(downloadsHref())}
          />
          <NavRow icon="Store" label={pt("p.store.title")} onPress={() => nav.router.push(storeHref())} />
        </Group>
      ) : null}

      {adv ? (
        <Group title={t("settings.section.mutes")}>
          {(mutes.data ?? []).length === 0 ? (
            <Block first>
              <AppText variant="bodySm" color="text2">
                {t("settings.mutes.empty")}
              </AppText>
            </Block>
          ) : (
            (mutes.data ?? []).map((m, i) => (
              <Block key={`${m.kind}:${m.ref}`} first={i === 0}>
                <View style={styles.muteRow}>
                  <View style={styles.flex}>
                    <AppText variant="body" numberOfLines={1}>
                      {m.ref}
                    </AppText>
                    <AppText variant="caption" color="text3">
                      {m.kind === "source" ? t("settings.mutes.sourceKind") : t("settings.mutes.topicKind")}
                    </AppText>
                  </View>
                  <Button
                    variant="ghost"
                    label={t("settings.mutes.unmute")}
                    onPress={() => toggleMute.mutate({ kind: m.kind, ref: m.ref, mute: false })}
                  />
                </View>
              </Block>
            ))
          )}
        </Group>
      ) : null}

      {adv ? (
        <Group title={t("settings.section.privacy")}>
          <SwitchRow
            first
            label={t("settings.analytics")}
            hint={t("settings.privacy.analyticsHint")}
            value={!prefs.analyticsOptOut}
            onChange={(on) => {
              setPref("analyticsOptOut", !on);
              setAnalyticsEnabled(on);
            }}
          />
          <NavRow
            icon="RotateCcw"
            label={t("settings.privacy.resetAnalytics")}
            onPress={() => void resetAnalyticsId()}
          />
          <NavRow
            icon="Download"
            label={t("settings.privacy.export")}
            onPress={() => void onExport()}
            hint={busy ? "…" : undefined}
          />
          <NavRow icon="X" label={t("settings.privacy.delete")} destructive onPress={onDelete} />
        </Group>
      ) : null}

      {adv ? (
        <Group title={t("settings.section.about")}>
          {LEGAL.map((l, i) => (
            <NavRow
              key={l.path}
              first={i === 0}
              icon={l.icon}
              label={t(l.key)}
              external
              onPress={() => void openWeb(`${SITE_URL}/${lang}/${l.path}`)}
            />
          ))}
          <NavRow
            icon="Mail"
            label={t("settings.about.feedback")}
            external
            onPress={() =>
              void openWeb(
                `mailto:geribildirim@adahaber.example?subject=${encodeURIComponent(t("settings.feedbackSubject"))}`,
              )
            }
          />
        </Group>
      ) : null}
      {isSenior ? (
        <Group title={st("senior.more")}>
          <NavRow
            first
            icon="ChevronDown"
            label={more ? st("senior.less") : st("senior.more")}
            onPress={() => setMore((v) => !v)}
          />
        </Group>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 20, paddingBottom: 40 },
  flex: { flex: 1 },
  stats: { flexDirection: "row", gap: 10 },
  stat: {
    flex: 1,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 12,
    gap: 2,
    alignItems: "flex-start",
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sample: { paddingTop: 4 },
  muteRow: { flexDirection: "row", alignItems: "center", gap: 8 },
});
