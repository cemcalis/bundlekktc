import { brand } from "@ada/shared";
import * as Notifications from "expo-notifications";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PressableScale,
  ScreenTopBar,
  Segmented,
  SkeletonList,
  StoryList,
  useToast,
} from "@/components";
import { usePrefs, useStoryList } from "@/data";
import { useBookmarks } from "@/features/common/bookmark";
import { useNav } from "@/features/common/nav";
import { useT } from "@/features/strings";
import { useI18n } from "@/i18n";
import { API_URL } from "@/lib/env";
import { readJson, writeJson } from "@/lib/storage";
import { useTheme } from "@/theme";
import type { PinKind } from "./config";
import { pinSupported, requestPin, syncWidgets, widgetsAvailable } from "./native";
import { WIDGET_PREFS_KEY, type WidgetPrefs } from "./WidgetBridge";

type Mode = "breaking" | "latest" | "district";
const isMode = (v: unknown): v is Mode => v === "breaking" || v === "latest" || v === "district";

/**
 * Haber Merkezi: the full-screen news hub opened from the widgets, the launcher shortcut, the Quick Settings tile and the
 * optional notification (ada://haber-merkezi). Big, calm, one list; the widget setup lives in a panel at the top.
 */
export default function HubScreen() {
  const t = useT();
  const nav = useNav();
  const { colors } = useTheme();
  const { prefs } = usePrefs();
  const bookmarks = useBookmarks();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(isMode(params.mode) ? params.mode : "breaking");
  useEffect(() => {
    if (isMode(params.mode)) setMode(params.mode);
  }, [params.mode]);

  const scope = { region: prefs.region };
  const breaking = useStoryList({ kind: "breaking" }, scope, { enabled: mode === "breaking" });
  const latest = useStoryList({ kind: "latest" }, scope, { enabled: mode === "latest" });
  const district = useStoryList(
    { kind: "district", id: prefs.district ?? "" },
    {},
    {
      enabled: mode === "district" && !!prefs.district,
    },
  );
  const active = mode === "breaking" ? breaking : mode === "latest" ? latest : district;
  // no breaking story right now: show the latest instead of an empty screen
  const fallback = mode === "breaking" && !breaking.isPending && (breaking.data?.stories.length ?? 0) === 0;
  const latestFallback = useStoryList({ kind: "latest" }, scope, { enabled: fallback });
  const list = fallback ? latestFallback : active;
  const stories = list.data?.stories ?? [];

  const header = (
    <View style={styles.header}>
      <Segmented<Mode>
        accessibilityLabel={t("hub.title")}
        value={mode}
        onChange={setMode}
        items={[
          { key: "breaking", label: t("hub.breaking") },
          { key: "latest", label: t("hub.latest") },
          { key: "district", label: t("hub.district") },
        ]}
      />
      <WidgetPanel />
    </View>
  );

  const empty =
    list.isPending && mode !== "district" ? (
      <SkeletonList count={4} />
    ) : list.isError ? (
      <ErrorState actionLabel={t("f.retry")} onAction={() => void list.refetch()} />
    ) : (
      <EmptyState
        title={mode === "district" && !prefs.district ? t("hub.emptyDistrict") : t("hub.empty")}
        body=""
      />
    );

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar title={t("hub.title")} onBack={nav.back} />
      <StoryList
        stories={stories}
        header={header}
        variantFor={(s) => (s.flags.breaking ? "breaking" : "standard")}
        bookmarkedIds={bookmarks.ids}
        onToggleBookmark={bookmarks.onToggle}
        onPressStory={(s) => nav.story(s)}
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        loadingMore={list.isFetchingNextPage}
        ended={stories.length > 0 && !list.hasNextPage}
        refreshing={list.isRefetching}
        onRefresh={() => void list.refetch()}
        empty={empty}
      />
    </View>
  );
}

/** Add-to-home-screen help (iOS: how-to text; Android: one tap pins a widget) and the Android notification switch. */
function WidgetPanel() {
  const t = useT();
  const toast = useToast();
  const { colors, radii } = useTheme();
  const { prefs } = usePrefs();
  const { locale } = useI18n();
  const [ongoing, setOngoing] = useState(false);
  // The how-to is long and only needed once: collapsed by default so the news stays the first thing seen.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void readJson<WidgetPrefs>(WIDGET_PREFS_KEY, { hubNotification: false }).then((p) =>
      setOngoing(p.hubNotification),
    );
  }, []);

  const pin = useCallback(
    (kind: PinKind) => {
      toast.show({ message: requestPin(kind) ? t("widgets.pinAsked") : t("widgets.pinUnsupported") });
    },
    [t, toast],
  );

  const toggleOngoing = useCallback(async () => {
    const next = !ongoing;
    if (next) {
      const perm = await Notifications.requestPermissionsAsync().catch(() => null);
      if (!perm?.granted) return void toast.show({ message: t("widgets.ongoingDenied") });
    }
    setOngoing(next);
    await writeJson(WIDGET_PREFS_KEY, { hubNotification: next });
    await syncWidgets({ apiUrl: API_URL, locale, district: prefs.district }, { hubNotification: next });
  }, [ongoing, locale, prefs.district, t, toast]);

  if (Platform.OS === "web" || !widgetsAvailable()) return null;
  const android = Platform.OS === "android";
  return (
    <View
      style={[
        styles.panel,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
      ]}
      accessibilityRole="summary"
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t("widgets.title")}
        accessibilityState={{ expanded: open }}
        haptic="tap"
        onPress={() => setOpen((v) => !v)}
        style={styles.panelHead}
      >
        <Icon name="Layers" size={20} color="brand" />
        <AppText variant="cardCompact" style={styles.flex}>
          {t("widgets.title")}
        </AppText>
        <View style={open ? styles.flip : undefined}>
          <Icon name="ChevronDown" size={20} color="text2" />
        </View>
      </PressableScale>
      {open ? (
        <>
          <AppText variant="body" color="text2">
            {t("widgets.intro")}
          </AppText>
          {android ? (
            <>
              {pinSupported() ? (
                <View style={styles.buttons}>
                  <Button variant="secondary" label={t("widgets.addHub")} onPress={() => pin("hub")} />
                  <Button variant="secondary" label={t("widgets.addTop")} onPress={() => pin("top")} />
                  <Button variant="secondary" label={t("widgets.addStory")} onPress={() => pin("story")} />
                </View>
              ) : (
                <AppText variant="caption" color="text3">
                  {t("widgets.pinUnsupported")}
                </AppText>
              )}
              <AppText variant="caption" color="text3">
                {t("widgets.leftScreen")}
              </AppText>
              <Button
                variant={ongoing ? "primary" : "secondary"}
                icon="BellRing"
                label={t("widgets.ongoing")}
                onPress={() => void toggleOngoing()}
              />
              <AppText variant="caption" color="text3">
                {t("widgets.ongoingHint")}
              </AppText>
            </>
          ) : (
            <AppText variant="body" color="text2">
              {t("widgets.ios", { brand: brand.name })}
            </AppText>
          )}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { gap: 12, paddingTop: 8, paddingBottom: 12 },
  panel: { padding: 14, gap: 10, borderWidth: StyleSheet.hairlineWidth },
  panelHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  buttons: { gap: 8 },
  flip: { transform: [{ rotate: "180deg" }] },
});
