import { createContext, type ReactNode, useContext, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { PressableScale } from "./Pressable";

interface MiniPlayerCtx {
  /** Mount any element in the slot above the tab bar (audio agent), or null to clear it. */
  setSlot: (node: ReactNode | null) => void;
  slot: ReactNode | null;
}
const Ctx = createContext<MiniPlayerCtx>({ setSlot: () => {}, slot: null });

export function MiniPlayerProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<ReactNode | null>(null);
  const v = useMemo(() => ({ slot, setSlot }), [slot]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
export const useMiniPlayer = () => useContext(Ctx);

/** Renders the slot content; the tab bar places this directly above itself (z-index miniPlayer 35). */
export function MiniPlayerHost() {
  const { slot } = useContext(Ctx);
  return slot ? <View>{slot}</View> : null;
}

export interface MiniPlayerBarProps {
  title: string;
  playing: boolean;
  /** 0..1 */
  progress: number;
  /** "02:14 / 06:40" */
  timeLabel?: string;
  onToggle: () => void;
  onOpen: () => void;
}

/** Presentational mini bar (DESIGN AudioPlayer): play/pause, title, progress, elapsed/total. */
export function MiniPlayerBar({ title, playing, progress, timeLabel, onToggle, onOpen }: MiniPlayerBarProps) {
  const { colors } = useTheme();
  const { t } = useI18n();
  return (
    <View
      style={[styles.bar, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}
      accessibilityLabel={t("a.player.mini")}
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={playing ? "Pause" : "Play"}
        haptic="tap"
        onPress={onToggle}
        style={[styles.play, { backgroundColor: colors.brand }]}
      >
        <Icon name={playing ? "Pause" : "Play"} size={18} color="brandContrast" fill />
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={title}
        onPress={onOpen}
        style={styles.text}
      >
        <AppText variant="label" numberOfLines={1}>
          {title}
        </AppText>
        {timeLabel ? (
          <AppText variant="caption" color="text3">
            {timeLabel}
          </AppText>
        ) : null}
      </PressableScale>
      <View style={[styles.track, { backgroundColor: colors.bgSunken }]}>
        <View
          style={[
            styles.fill,
            {
              backgroundColor: colors.brand,
              width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },
  play: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
  track: { position: "absolute", start: 0, end: 0, top: 0, height: 2 },
  fill: { height: 2 },
});
