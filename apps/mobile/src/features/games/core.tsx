import type { GameStats } from "@ada/shared";
import * as Clipboard from "expo-clipboard";
import { type ReactNode, useEffect, useState } from "react";
import { Platform, Share, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  GlassScene,
  Icon,
  PressableScale,
  ScreenTopBar,
  Sheet,
  useGutter,
} from "@/components";
import { useNav } from "@/features/common/nav";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";
import { type GamesLang, type GamesStrings, gamesLang, gamesStrings } from "./i18n";

export function useGames(): { lang: GamesLang; s: GamesStrings } {
  const { locale } = useI18n();
  const lang = gamesLang(locale);
  return { lang, s: gamesStrings(lang, locale) };
}

/** Frame shared by the three games: top bar with how-to and stats, centred column, two sheets. */
export function GameFrame({
  s,
  title,
  subtitle,
  help,
  stats,
  statsLabels,
  statsOpen,
  onStatsOpen,
  tint,
  children,
}: {
  s: GamesStrings;
  title: string;
  subtitle: string;
  help: ReactNode;
  stats: GameStats;
  statsLabels?: string[];
  statsOpen: boolean;
  onStatsOpen: (open: boolean) => void;
  /** Colour of the game's Aura backdrop. */
  tint?: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const nav = useNav();
  const gutter = useGutter();
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <GlassScene tint={tint}>
        <ScreenTopBar
          title={title}
          onBack={nav.back}
          trailing={
            <View style={styles.trailing}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={s.help}
                onPress={() => setHelpOpen(true)}
                style={styles.iconBtn}
              >
                <AppText variant="label" color="text2">
                  ?
                </AppText>
              </PressableScale>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={s.stats}
                onPress={() => onStatsOpen(true)}
                style={styles.iconBtn}
              >
                <Icon name="Trophy" size={20} color="text2" />
              </PressableScale>
            </View>
          }
        />
        <View style={[styles.body, { paddingHorizontal: gutter }]}>
          <AppText variant="caption" color="text2" style={styles.subtitle}>
            {subtitle}
          </AppText>
          {children}
        </View>
      </GlassScene>
      <Sheet visible={helpOpen} onClose={() => setHelpOpen(false)} title={s.help}>
        <View style={styles.sheetBody}>{help}</View>
      </Sheet>
      <Sheet visible={statsOpen} onClose={() => onStatsOpen(false)} title={s.stats}>
        <StatsBody s={s} stats={stats} labels={statsLabels} />
      </Sheet>
    </View>
  );
}

export function StatsBody({ s, stats, labels }: { s: GamesStrings; stats: GameStats; labels?: string[] }) {
  const { colors, radii } = useTheme();
  const max = Math.max(1, ...stats.dist);
  const rate = stats.played ? Math.round((stats.won / stats.played) * 100) : 0;
  const cells: [string, number][] = [
    [s.played, stats.played],
    [s.winRate, rate],
    [s.streak, stats.streak],
    [s.maxStreak, stats.maxStreak],
  ];
  return (
    <View style={styles.sheetBody}>
      <View style={styles.statRow}>
        {cells.map(([k, v]) => (
          <View key={k} style={styles.statCell}>
            <AppText variant="h2">{String(v)}</AppText>
            <AppText variant="caption" color="text3" style={styles.center}>
              {k}
            </AppText>
          </View>
        ))}
      </View>
      <AppText variant="label" color="text2">
        {s.distribution}
      </AppText>
      {stats.dist.map((n, i) => (
        <View key={i} style={styles.histRow}>
          <AppText variant="caption" color="text2" style={styles.histLabel}>
            {labels?.[i] ?? String(i + 1)}
          </AppText>
          <View
            style={[
              styles.bar,
              {
                width: `${Math.max(8, (n / max) * 100)}%`,
                backgroundColor: colors.brand,
                borderRadius: radii.sm,
                opacity: n === 0 ? 0.35 : 1,
              },
            ]}
          >
            <AppText variant="caption" color="brandContrast">
              {String(n)}
            </AppText>
          </View>
        </View>
      ))}
    </View>
  );
}

export function Countdown({ nextAt, label }: { nextAt: string; label: string }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Date.parse(nextAt) - Date.now()));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [nextAt]);
  if (left === null) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  const t = `${p(Math.floor(left / 3_600_000))}:${p(Math.floor(left / 60_000) % 60)}:${p(Math.floor(left / 1000) % 60)}`;
  return (
    <AppText variant="caption" color="text2" style={styles.center}>
      {`${label} ${t}`}
    </AppText>
  );
}

export function ShareResult({ text, s }: { text: string; s: GamesStrings }) {
  const [msg, setMsg] = useState("");
  const run = async () => {
    try {
      if (Platform.OS === "web") {
        await Clipboard.setStringAsync(text);
        setMsg(s.copied);
      } else await Share.share({ message: text });
    } catch {
      setMsg(s.shareFailed);
    }
    setTimeout(() => setMsg(""), 2200);
  };
  return (
    <View style={styles.shareWrap}>
      <Button label={s.share} icon="Share2" onPress={run} />
      <AppText variant="caption" color="text2" accessibilityLiveRegion="polite">
        {msg}
      </AppText>
    </View>
  );
}

export function LoadError({ s, onRetry }: { s: GamesStrings; onRetry: () => void }) {
  return (
    <View style={styles.errorWrap} accessibilityRole="alert">
      <AppText variant="body" color="text2" style={styles.center}>
        {s.loadError}
      </AppText>
      <Button label={s.retry} variant="secondary" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { flex: 1, alignItems: "center", gap: 12, paddingBottom: 24 },
  subtitle: { textAlign: "center" },
  trailing: { flexDirection: "row", alignItems: "center" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  sheetBody: { gap: 12, padding: 20 },
  statRow: { flexDirection: "row", justifyContent: "space-between" },
  statCell: { flex: 1, alignItems: "center" },
  center: { textAlign: "center" },
  histRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  histLabel: { width: 20, textAlign: "center" },
  bar: { minWidth: 28, paddingHorizontal: 8, paddingVertical: 3, alignItems: "flex-end" },
  shareWrap: { alignItems: "center", gap: 6 },
  errorWrap: { alignItems: "center", gap: 12, paddingVertical: 48 },
});
