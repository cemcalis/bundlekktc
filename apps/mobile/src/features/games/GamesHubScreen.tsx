import { type GameId, type GamesToday, kktcDateKey, liveStreak } from "@ada/shared";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, GlassPanel, GlassScene, Icon, type IconName, Screen, ScreenTopBar } from "@/components";
import { useNav } from "@/features/common/nav";
import { useTheme } from "@/theme";
import { gamesApi } from "./api";
import { Countdown, useGames } from "./core";
import { loadStats, readState } from "./storage";

const ICON: Record<GameId, IconName> = { kelime: "Sparkles", esle: "Zap", bilmece: "Newspaper" };
const ORDER: GameId[] = ["kelime", "esle", "bilmece"];

interface Local {
  streak: number;
  done: boolean;
  started: boolean;
}

/** Entry screen of the daily games. Cards stay tappable with the API down. */
export default function GamesHubScreen() {
  const { s } = useGames();
  const { colors, radii } = useTheme();
  const nav = useNav();
  const [today, setToday] = useState<GamesToday | null>(null);
  const [local, setLocal] = useState<Partial<Record<GameId, Local>>>({});

  useEffect(() => {
    let live = true;
    gamesApi
      .today()
      .then((t) => live && setToday(t))
      .catch(() => undefined);
    const day = kktcDateKey();
    (async () => {
      const out: Partial<Record<GameId, Local>> = {};
      for (const g of ORDER) {
        const [st, state] = await Promise.all([
          loadStats(g),
          readState<{ date?: string; rows?: unknown[]; found?: unknown[]; answers?: unknown[] }>(
            `${g}.state`,
          ),
        ]);
        out[g] = {
          streak: liveStreak(st, day),
          done: st.lastPlayedDate === day,
          started: !!(
            state?.date === day &&
            (state.rows?.length || state.found?.length || state.answers?.some(Boolean))
          ),
        };
      }
      if (live) setLocal(out);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <GlassScene>
        <ScreenTopBar title={s.hubTitle} onBack={nav.back} />
        <Screen transparent topInset={false} contentStyle={styles.content}>
          <AppText color="text2">{s.hubIntro}</AppText>
          {ORDER.map((id, i) => {
            const card = today?.games.find((g) => g.id === id);
            const off = card && !card.available;
            const l = local[id];
            return (
              <GlassPanel
                key={id}
                enter={{ scope: "games-hub", index: i }}
                accessibilityRole="link"
                accessibilityLabel={`${s.g[id].name}, ${s.g[id].tag}`}
                haptic="tap"
                onPress={() => nav.router.push(`/games/${id}`)}
                padding={18}
                tint={colors.brand}
                style={{ opacity: off ? 0.7 : 1 }}
              >
                <View style={styles.row}>
                  <View style={[styles.badge, { backgroundColor: colors.brandSoft, borderRadius: radii.lg }]}>
                    <Icon name={ICON[id]} size={24} color="brandSoftText" />
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="h3">{s.g[id].name}</AppText>
                    <AppText variant="caption" color="text2">
                      {s.g[id].tag}
                    </AppText>
                    <AppText variant="label" color="brand">
                      {`${off ? s.unavailable : l?.done ? s.done : l?.started ? s.resume : s.play}${card && !off ? ` · #${card.number}` : ""}`}
                    </AppText>
                  </View>
                  {l && l.streak > 0 ? (
                    <View
                      style={[
                        styles.streak,
                        { backgroundColor: colors.accentSoft, borderRadius: radii.pill },
                      ]}
                    >
                      <AppText variant="labelSm" color="accentText">{`${s.streak} ${l.streak}`}</AppText>
                    </View>
                  ) : null}
                  <Icon name="ChevronRight" size={20} color="text2" directional />
                </View>
              </GlassPanel>
            );
          })}
          {today ? <Countdown nextAt={today.nextAt} label={s.next} /> : null}
        </Screen>
      </GlassScene>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { gap: 16, paddingTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  badge: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  streak: { paddingHorizontal: 10, paddingVertical: 4 },
});
