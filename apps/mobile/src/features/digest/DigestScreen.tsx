import { useEffect } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  AppText,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  PressableScale,
  ScreenTopBar,
  SkeletonList,
  useGutter,
} from "@/components";
import { useDigest } from "@/data";
import { useNav } from "@/features/common/nav";
import { openExternal } from "@/features/share/share-actions";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";
import { jumpTo, loadDigest, SPEEDS, seek, setRate, setSleep, toggle, usePlayer } from "./player";

/** Günün Özeti: karaoke-style line view, transport, speed, sleep timer, headline list. */
export default function DigestScreen() {
  const t = useT();
  const { colors, radii } = useTheme();
  const gutter = useGutter();
  const nav = useNav();
  const digest = useDigest();
  const p = usePlayer();
  const d = digest.data;
  useEffect(() => {
    if (d) void loadDigest(d);
  }, [d]);

  const playing = p.status === "playing";
  const current = p.segments[p.index];
  const next = p.segments[p.index + 1];
  const left = p.sleepAt ? Math.max(1, Math.ceil((p.sleepAt - Date.now()) / 60_000)) : null;

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar title={t("digest.title")} onBack={nav.back} />
      {digest.isLoading ? (
        <View style={{ paddingHorizontal: gutter }}>
          <SkeletonList count={2} />
        </View>
      ) : !d ? (
        digest.isError && !(digest.error as { status?: number } | null)?.status ? (
          <ErrorState onAction={() => void digest.refetch()} />
        ) : (
          <EmptyState
            title={t("digest.unavailable")}
            body={t("digest.unavailableHint")}
            actionLabel={t("f.goHome")}
            onAction={() => nav.router.replace("/")}
          />
        )
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 56, gap: 20 }}>
          <View style={{ gap: 4 }}>
            <AppText variant="overline" color="text3">
              {d.edition === "morning" ? t("digest.morning") : t("digest.evening")}
            </AppText>
            <AppText variant="h1" accessibilityRole="header">
              {d.title}
            </AppText>
            <AppText variant="caption" color="accentText">
              {d.aiLabel || t("digest.aiNote")}
            </AppText>
          </View>

          <View
            style={[
              styles.stage,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.xl },
            ]}
            accessibilityLiveRegion="polite"
          >
            <AppText variant="caption" color="text3">
              {t("digest.progress", {
                current: Math.min(p.index + 1, Math.max(1, p.segments.length)),
                total: p.segments.length,
              })}
            </AppText>
            <AppText variant="h2" color="text1" style={styles.now}>
              {current ?? ""}
            </AppText>
            {next ? (
              <AppText variant="bodyLg" color="text3" numberOfLines={3}>
                {next}
              </AppText>
            ) : null}
          </View>

          <View style={styles.transport}>
            <Ctl icon="SkipBack" label={t("digest.prev")} onPress={() => seek(-1)} />
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={playing ? t("digest.pause") : t("digest.play")}
              haptic="tap"
              onPress={toggle}
              style={[styles.play, { backgroundColor: colors.brand }]}
            >
              <Icon name={playing ? "Pause" : "Play"} size={30} color="brandContrast" fill />
            </PressableScale>
            <Ctl icon="SkipForward" label={t("digest.next")} onPress={() => seek(1)} />
          </View>

          {p.voiceMissing ? (
            <AppText variant="caption" color="warning">
              {t("digest.noVoice")}
            </AppText>
          ) : null}

          <View style={styles.block}>
            <AppText variant="overline" color="text3">
              {t("digest.speed")}
            </AppText>
            <View style={styles.row}>
              {SPEEDS.map((s) => (
                <Chip
                  key={s}
                  label={t("digest.speedValue", { value: s })}
                  selected={p.rate === s}
                  onPress={() => setRate(s)}
                />
              ))}
            </View>
          </View>
          <View style={styles.block}>
            <AppText variant="overline" color="text3">
              {left ? t("digest.sleepActive", { count: left }) : t("digest.sleep")}
            </AppText>
            <View style={styles.row}>
              <Chip
                icon="Clock"
                label={t("digest.sleepOff")}
                selected={p.sleep === null}
                onPress={() => setSleep(null)}
              />
              {[5, 15, 30].map((m) => (
                <Chip
                  key={m}
                  icon="Clock"
                  label={t("digest.sleepMins", { count: m })}
                  selected={p.sleep === m}
                  onPress={() => setSleep(m)}
                />
              ))}
            </View>
          </View>

          <View style={styles.block}>
            <AppText variant="h3" accessibilityRole="header">
              {t("digest.items")}
            </AppText>
            {d.items.map((it, i) => (
              <View key={it.storyShortId} style={[styles.item, { borderColor: colors.border }]}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={`${i + 1}. ${it.headline}`}
                  onPress={() => jumpTo(i)}
                  style={styles.itemMain}
                >
                  <View
                    style={[styles.num, { backgroundColor: i === p.index ? colors.brand : colors.bgSunken }]}
                  >
                    <AppText variant="labelSm" color={i === p.index ? "brandContrast" : "text2"}>
                      {i + 1}
                    </AppText>
                  </View>
                  <AppText variant="cardCompact" style={styles.flex} numberOfLines={3}>
                    {it.headline}
                  </AppText>
                </PressableScale>
                <PressableScale
                  accessibilityRole="link"
                  accessibilityLabel={`${t("digest.openStory")}: ${it.headline}`}
                  onPress={() =>
                    nav.router.push({
                      pathname: "/story/[ref]",
                      params: { ref: it.path.split("/").pop() ?? it.storyShortId },
                    })
                  }
                  style={styles.open}
                >
                  <Icon name="ChevronRight" size={20} color="text3" directional />
                </PressableScale>
              </View>
            ))}
          </View>
          {d.whatsappText ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t("digest.share")}
              onPress={() => void openExternal(`https://wa.me/?text=${encodeURIComponent(d.whatsappText)}`)}
              style={[styles.wa, { borderColor: colors.border, borderRadius: radii.md }]}
            >
              <Icon name="MessageCircle" size={20} color="brand" />
              <AppText variant="label" color="brand">
                {t("digest.share")}
              </AppText>
            </PressableScale>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function Ctl({
  icon,
  label,
  onPress,
}: {
  icon: "SkipBack" | "SkipForward";
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      haptic="tap"
      onPress={onPress}
      style={[styles.ctl, { backgroundColor: colors.bgSunken }]}
    >
      <Icon name={icon} size={22} color="text1" directional />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stage: { borderWidth: 1, padding: 20, gap: 12, minHeight: 200 },
  now: { fontSize: 22, lineHeight: 30 },
  transport: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 28 },
  play: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  ctl: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  block: { gap: 10 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  item: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },
  itemMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  num: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  open: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  wa: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 52,
    borderWidth: 1,
  },
});
