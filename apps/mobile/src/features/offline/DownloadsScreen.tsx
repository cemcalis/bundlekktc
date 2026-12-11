import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Chip,
  EmptyState,
  GlassScene,
  GlassSurface,
  Icon,
  PressableScale,
  ScreenTopBar,
  SectionHeader,
  useGutter,
  useToast,
} from "@/components";
import { useIsOnline, useSaved } from "@/data";
import { usePT } from "@/features/catalog/strings";
import { refOf } from "@/features/common/nav";
import { readerHref } from "@/features/reader/href";
import { SwitchRow } from "@/features/settings/ui";
import { useTheme } from "@/theme";
import { downloadGroup, useDownloadJob } from "./downloader";
import {
  useDownloadGroups,
  useGroupStories,
  useOfflinePrefs,
  useOfflineUsage,
  useRefreshOffline,
} from "./hooks";
import { formatBytes, LIMITS_MB } from "./logic";
import { offlineStore } from "./store";

/** İndirilenler: storage controls (limit, Wi-Fi only), download the saved list, per-group delete and offline reading. */
export default function DownloadsScreen() {
  const t = usePT();
  const router = useRouter();
  const gutter = useGutter();
  const toast = useToast();
  const online = useIsOnline();
  const { colors, radii } = useTheme();
  const groups = useDownloadGroups();
  const usage = useOfflineUsage();
  const saved = useSaved();
  const refresh = useRefreshOffline();
  const job = useDownloadJob();
  const { prefs, update } = useOfflinePrefs();
  const [open, setOpen] = useState<string | null>(null);
  const bytes = usage.data?.bytes ?? 0;
  const limit = prefs.limitMb * 1024 * 1024;
  const savedIds = (saved.data ?? []).filter((s) => s.subject === "story").map((s) => s.shortId);

  const downloadSaved = async () => {
    const r = await downloadGroup({ id: "saved", kind: "saved", title: t("p.off.src.saved") }, savedIds);
    void refresh();
    if (r.error === "network") toast.show({ message: t("p.off.needNetwork") });
    else if (r.error === "wifi") toast.show({ message: t("p.off.wifiBlocked") });
    else if (r.error) toast.show({ message: t("p.off.failed") });
    else toast.show({ message: t("p.off.done", { count: r.stored }) });
  };
  const clearAll = () =>
    Alert.alert(t("p.off.clearAll"), undefined, [
      { text: t("p.push.later"), style: "cancel" },
      {
        text: t("p.off.deleteGroup"),
        style: "destructive",
        onPress: () => {
          void offlineStore.clearAll().then(() => {
            void refresh();
            toast.show({ message: t("p.off.cleared") });
          });
        },
      },
    ]);

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <GlassScene>
        <ScreenTopBar
          title={t("p.off.title")}
          onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        />
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 48, gap: 20 }}>
          <View style={styles.gap6}>
            <AppText variant="display" accessibilityRole="header">
              {t("p.off.title")}
            </AppText>
            <AppText variant="body" color="text2">
              {t("p.off.subtitle")}
            </AppText>
          </View>

          <GlassSurface material="lite" interactive={false} radius={radii.xl} style={styles.card}>
            <AppText variant="label">{t("p.off.storage")}</AppText>
            <AppText variant="bodySm" color="text2">
              {t("p.off.used", { size: formatBytes(bytes, t.locale), count: usage.data?.count ?? 0 })}
            </AppText>
            <View
              accessible
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: Math.min(100, Math.round((bytes / limit) * 100)) }}
              style={[styles.bar, { backgroundColor: colors.bgSunken }]}
            >
              <View
                style={[
                  styles.fill,
                  { backgroundColor: colors.brand, width: `${Math.min(100, (bytes / limit) * 100)}%` },
                ]}
              />
            </View>
            <AppText variant="labelSm" color="text2">
              {t("p.off.limit")}
            </AppText>
            <View style={styles.chips}>
              {LIMITS_MB.map((mb) => (
                <Chip
                  key={mb}
                  label={`${mb} MB`}
                  selected={prefs.limitMb === mb}
                  onPress={() => update({ limitMb: mb })}
                />
              ))}
            </View>
            <AppText variant="caption" color="text3">
              {t("p.off.limitHint")}
            </AppText>
            <SwitchRow
              first
              label={t("p.off.wifiOnly")}
              value={prefs.wifiOnly}
              onChange={(v) => update({ wifiOnly: v })}
            />
          </GlassSurface>

          <View style={styles.gap6}>
            <Button
              block
              icon="Download"
              variant="secondary"
              loading={job.groupId === "saved" && !job.error}
              disabled={savedIds.length === 0 || !online}
              label={
                job.groupId === "saved" && !job.error
                  ? t("p.off.downloading", { done: job.done, total: job.total })
                  : t("p.off.saved")
              }
              onPress={() => void downloadSaved()}
            />
            <AppText variant="caption" color="text3">
              {t("p.off.savedHint")}
            </AppText>
          </View>

          <SectionHeader title={t("p.store.downloads")} />
          {(groups.data?.length ?? 0) === 0 ? (
            <EmptyState body={t("p.off.empty")} />
          ) : (
            groups.data?.map((g) => (
              <GlassSurface
                key={g.id}
                material="lite"
                interactive={false}
                radius={radii.lg}
                style={styles.group}
              >
                <View style={styles.row}>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityState={{ expanded: open === g.id }}
                    accessibilityLabel={g.title}
                    haptic="tap"
                    onPress={() => setOpen(open === g.id ? null : g.id)}
                    style={[styles.row, styles.flex]}
                  >
                    <Icon name={g.kind === "saved" ? "Bookmark" : "Package"} size={20} color="text2" />
                    <View style={styles.flex}>
                      <AppText variant="label">{g.title}</AppText>
                      <AppText variant="caption" color="text3">
                        {t("p.off.stories", { count: g.count })} · {formatBytes(g.bytes, t.locale)}
                      </AppText>
                    </View>
                  </PressableScale>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`${t("p.off.deleteGroup")}: ${g.title}`}
                    haptic="tap"
                    onPress={() => {
                      void offlineStore.deleteGroup(g.id).then(refresh);
                    }}
                    style={styles.iconBtn}
                  >
                    <Icon name="Trash2" size={20} color="text2" />
                  </PressableScale>
                </View>
                {open === g.id ? (
                  <GroupStories id={g.id} onOpen={(s) => router.push(readerHref(refOf(s)))} />
                ) : null}
              </GlassSurface>
            ))
          )}
          {(groups.data?.length ?? 0) > 0 ? (
            <Button block variant="ghost" icon="Trash2" label={t("p.off.clearAll")} onPress={clearAll} />
          ) : null}
        </ScrollView>
      </GlassScene>
    </View>
  );
}

function GroupStories({
  id,
  onOpen,
}: {
  id: string;
  onOpen: (s: { slug: string; shortId: string }) => void;
}) {
  const stories = useGroupStories(id);
  return (
    <View style={styles.stories}>
      {stories.data?.map((s) => (
        <PressableScale
          key={s.shortId}
          accessibilityRole="link"
          accessibilityLabel={s.headline.text}
          haptic="tap"
          onPress={() => onOpen(s)}
          style={styles.storyRow}
        >
          <AppText variant="bodySm" numberOfLines={2}>
            {s.headline.text}
          </AppText>
        </PressableScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap6: { gap: 6 },
  card: { padding: 16, gap: 10 },
  bar: { height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  group: { padding: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  stories: { paddingStart: 32, gap: 2 },
  storyRow: { minHeight: 44, justifyContent: "center" },
});
