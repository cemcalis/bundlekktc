import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Icon, PressableScale } from "@/components";
import { useTheme } from "@/theme";
import { atRate, chapterAt, chapterFills, clock, elapsedMs } from "./machine";
import { cycleRate, cycleVoice, goToStory, nextStory, prevStory, toggle, useBriefingPlayer } from "./player";
import { useBT } from "./strings";
import type { Briefing } from "./types";

const TABULAR = { fontVariant: ["tabular-nums" as const] };

/** Re-render while playing so the bar moves inside a sentence (4 Hz; no layout animation). */
function useTick(active: boolean): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setN((x) => x + 1), 250);
    return () => clearInterval(id);
  }, [active]);
  return n;
}

/**
 * Pinned audio player: now-playing line, one progress segment per story (tap to jump), elapsed / total,
 * speed, previous / play / next story, voice. Kolay mod: bigger targets, no voice picker.
 */
export function BriefingPlayerBar({ briefing }: { briefing: Briefing }) {
  const t = useBT();
  const { colors, radii, isSenior, minTap } = useTheme();
  const p = useBriefingPlayer();
  const playing = p.status === "playing";
  useTick(playing);
  const tr = p.track;
  if (!tr) return null;

  const cur = tr.sentences[p.index];
  const within = playing && cur ? Math.min(0.98, ((Date.now() - p.sentenceAt) * p.rate) / cur.durationMs) : 0;
  const fills = chapterFills(tr, p, within);
  const chapter = chapterAt(tr, p.index);
  const item = chapter >= 0 ? briefing.items[chapter] : undefined;
  const first = tr.chapters[0]?.from ?? 0;
  const label =
    chapter >= 0
      ? t("briefing.storyOf", { current: chapter + 1, total: briefing.items.length })
      : p.status === "idle"
        ? t(briefing.edition === "morning" ? "briefing.edition.morning" : "briefing.edition.evening")
        : p.index < first
          ? t("briefing.intro")
          : t("briefing.outro");
  const elapsed = clock(atRate(elapsedMs(tr, p, within), p.rate));
  const total = clock(atRate(tr.totalMs, p.rate));
  const big = isSenior ? 76 : 64;
  const side = Math.max(48, minTap);
  const voice = p.voices.find((v) => v.id === p.voiceId);
  const showVoice = !isSenior && p.voices.length > 1;
  const playLabel =
    p.status === "ended" ? t("briefing.replay") : playing ? t("briefing.pause") : t("briefing.play");

  return (
    <View style={styles.wrap}>
      {p.unavailable || p.noVoice ? (
        <AppText variant="caption" color="text2" accessibilityLiveRegion="polite">
          {p.unavailable ? t("briefing.speechOff") : t("briefing.noVoice")}
        </AppText>
      ) : null}
      <View style={styles.nowRow} accessibilityLiveRegion="polite">
        <AppText variant="labelSm" color="accentText">
          {label}
        </AppText>
        <AppText variant="caption" color="text2" style={[styles.time, TABULAR]}>
          {t("briefing.time", { elapsed, total })}
        </AppText>
      </View>
      {item ? (
        <AppText variant="label" numberOfLines={1}>
          {item.headline}
        </AppText>
      ) : null}

      <View style={styles.segments}>
        {tr.chapters.map((c, i) => (
          <PressableScale
            key={c.itemIndex}
            accessibilityRole="button"
            accessibilityLabel={t("briefing.goTo", { n: i + 1 })}
            accessibilityState={{ selected: i === chapter }}
            onPress={() => goToStory(i)}
            compact
            hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
            style={[styles.segHit, { height: isSenior ? 40 : 30 }]}
          >
            <View style={[styles.segTrack, { backgroundColor: colors.borderStrong }]}>
              <View
                style={[
                  styles.segFill,
                  { backgroundColor: colors.brand, width: `${Math.round((fills[i] ?? 0) * 100)}%` },
                ]}
              />
            </View>
          </PressableScale>
        ))}
      </View>

      <View style={styles.controls}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t("briefing.speed", { value: p.rate })}
          onPress={cycleRate}
          haptic="tap"
          style={[
            styles.pill,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.pill,
              minWidth: side,
            },
          ]}
        >
          <AppText variant="label" style={TABULAR}>
            {`${p.rate}x`}
          </AppText>
        </PressableScale>

        <View style={styles.transport}>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("briefing.prev")}
            onPress={prevStory}
            haptic="tap"
            style={[styles.round, { width: side, height: side, borderRadius: side / 2 }]}
          >
            <Icon name="SkipBack" size={isSenior ? 28 : 24} directional />
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={playLabel}
            onPress={toggle}
            haptic="press"
            style={[
              styles.round,
              { width: big, height: big, borderRadius: big / 2, backgroundColor: colors.brand },
            ]}
          >
            <Icon name={playing ? "Pause" : "Play"} size={isSenior ? 34 : 28} color="brandContrast" fill />
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("briefing.next")}
            onPress={nextStory}
            haptic="tap"
            style={[styles.round, { width: side, height: side, borderRadius: side / 2 }]}
          >
            <Icon name="SkipForward" size={isSenior ? 28 : 24} directional />
          </PressableScale>
        </View>

        {showVoice ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("briefing.voice", { name: voice?.name ?? "" })}
            onPress={cycleVoice}
            haptic="tap"
            style={[
              styles.pill,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.pill,
                minWidth: side,
              },
            ]}
          >
            <Icon name="Volume2" size={18} color="text2" />
          </PressableScale>
        ) : (
          <View style={{ minWidth: side }} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6, paddingTop: 4 },
  nowRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  time: { flexShrink: 0 },
  segments: { flexDirection: "row", gap: 4, alignItems: "center" },
  segHit: { flex: 1, justifyContent: "center" },
  segTrack: { height: 5, borderRadius: 3, overflow: "hidden" },
  segFill: { height: 5, borderRadius: 3, alignSelf: "flex-start" },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 2 },
  transport: { flexDirection: "row", alignItems: "center", gap: 12 },
  round: { alignItems: "center", justifyContent: "center" },
  pill: {
    height: 40,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
});
