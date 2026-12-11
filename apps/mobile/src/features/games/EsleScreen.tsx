import {
  ESLE_MAX_MISTAKES,
  ESLE_PAIRS,
  type EsleMeta,
  type GameStats,
  recordResult,
  shareEsle,
} from "@ada/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, ScrollView, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { AppText, PressableScale } from "@/components";
import { haptic } from "@/lib/haptics";
import { useControlFill, useTheme } from "@/theme";
import { gamesApi } from "./api";
import { Countdown, GameFrame, LoadError, ShareResult, useGames } from "./core";
import { loadStats, readState, saveStats, writeState } from "./storage";

interface Found {
  a: number;
  b: number;
  relation: string;
  tone: number;
}
interface Saved {
  date: string;
  found: Found[];
  mistakes: number;
  status: "playing" | "won" | "lost";
}
const EMPTY: GameStats = {
  played: 0,
  won: 0,
  streak: 0,
  maxStreak: 0,
  lastPlayedDate: null,
  dist: [0, 0, 0, 0, 0, 0],
};

function Card({
  text,
  selected,
  wrong,
  tone,
  disabled,
  onPress,
}: {
  text: string;
  selected: boolean;
  wrong: boolean;
  tone?: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors, radii, reducedMotion } = useTheme();
  const ctl = useControlFill();
  const shake = useSharedValue(0);
  const rise = useSharedValue(0);
  useEffect(() => {
    if (wrong && !reducedMotion)
      shake.value = withSequence(
        withTiming(-6, { duration: 60 }),
        withTiming(6, { duration: 80 }),
        withTiming(-4, { duration: 80 }),
        withTiming(0, { duration: 60 }),
      );
  }, [wrong, reducedMotion, shake]);
  useEffect(() => {
    rise.value = withTiming(selected && !reducedMotion ? -3 : 0, { duration: 140 });
  }, [selected, reducedMotion, rise]);
  const anim = useAnimatedStyle(() => ({
    transform: [{ translateX: shake.value }, { translateY: rise.value }],
  }));
  const tones = [
    { bg: colors.brandSoft, fg: colors.brandSoftText, bd: colors.brand },
    { bg: colors.accentSoft, fg: colors.accentText, bd: colors.accent },
    { bg: colors.successSoft, fg: colors.success, bd: colors.success },
  ];
  const t = tone !== undefined ? tones[tone % 3] : undefined;
  const bg = t ? t.bg : selected ? colors.brand : ctl;
  const fg = t ? t.fg : selected ? colors.brandContrast : colors.text1;
  const bd = t ? t.bd : wrong ? colors.warning : selected ? colors.brand : colors.border;
  return (
    <Animated.View style={[styles.cardWrap, anim]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={text}
        accessibilityState={{ selected, disabled }}
        disabled={disabled}
        onPress={onPress}
        style={[styles.card, { backgroundColor: bg, borderColor: bd, borderRadius: radii.lg }]}
      >
        <AppText variant="label" style={[styles.cardText, { color: fg }]}>
          {text}
        </AppText>
      </PressableScale>
    </Animated.View>
  );
}

export default function EsleScreen() {
  const { lang, s } = useGames();
  const { colors, radii } = useTheme();
  const [meta, setMeta] = useState<EsleMeta | null>(null);
  const [failed, setFailed] = useState(false);
  const [found, setFound] = useState<Found[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [status, setStatus] = useState<Saved["status"]>("playing");
  const [sel, setSel] = useState<number[]>([]);
  const [wrong, setWrong] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<GameStats>(EMPTY);
  const [statsOpen, setStatsOpen] = useState(false);
  const [nextAt, setNextAt] = useState<string | null>(null);
  const relations = useRef(new Map<string, number>());
  const toneOf = (rel: string) => {
    if (!relations.current.has(rel)) relations.current.set(rel, relations.current.size % 3);
    return relations.current.get(rel) ?? 0;
  };

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [m, today, st] = await Promise.all([gamesApi.esle(), gamesApi.today(), loadStats("esle")]);
      setMeta(m);
      setNextAt(today.nextAt);
      setStats(st);
      const saved = await readState<Saved>("esle.state");
      if (saved && saved.date === m.date) {
        setFound(saved.found);
        setMistakes(saved.mistakes);
        setStatus(saved.status);
      } else
        await writeState("esle.state", {
          date: m.date,
          found: [],
          mistakes: 0,
          status: "playing",
        } satisfies Saved);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const conclude = (date: string, won: boolean, m: number) => {
    setStats((prev) => {
      const upd = recordResult(prev, date, won, won ? Math.min(m, ESLE_MAX_MISTAKES) : null);
      void saveStats("esle", upd);
      return upd;
    });
    setTimeout(() => setStatsOpen(true), 900);
  };

  const pick = async (id: number) => {
    if (!meta || busy || status !== "playing" || found.some((f) => f.a === id || f.b === id)) return;
    if (sel.includes(id)) {
      setSel(sel.filter((x) => x !== id));
      return;
    }
    const next = [...sel, id];
    setSel(next);
    haptic("tap");
    if (next.length < 2) return;
    setBusy(true);
    const [a, b] = next as [number, number];
    try {
      const r = await gamesApi.esleCheck(a, b, meta.date, lang);
      if (r.match) {
        const rel = r.relation ?? "";
        const nf = [...found, { a, b, relation: rel, tone: toneOf(rel) }];
        const won = nf.length === ESLE_PAIRS;
        const st = won ? "won" : "playing";
        setFound(nf);
        setStatus(st);
        setSel([]);
        haptic("success");
        AccessibilityInfo.announceForAccessibility(rel);
        await writeState("esle.state", { date: meta.date, found: nf, mistakes, status: st } satisfies Saved);
        if (won) conclude(meta.date, true, mistakes);
      } else {
        const m = mistakes + 1;
        const lost = m >= ESLE_MAX_MISTAKES;
        setWrong([a, b]);
        setMistakes(m);
        haptic("warning");
        AccessibilityInfo.announceForAccessibility(s.esle.wrong);
        setTimeout(() => {
          setWrong([]);
          setSel([]);
        }, 420);
        if (lost) {
          setStatus("lost");
          try {
            const rv = await gamesApi.esleReveal(m, meta.date, lang);
            const all = rv.pairs.map((p) => ({
              a: p.a,
              b: p.b,
              relation: p.relation,
              tone: toneOf(p.relation),
            }));
            setFound(all);
            await writeState("esle.state", {
              date: meta.date,
              found: all,
              mistakes: m,
              status: "lost",
            } satisfies Saved);
          } catch {
            await writeState("esle.state", {
              date: meta.date,
              found,
              mistakes: m,
              status: "lost",
            } satisfies Saved);
          }
          conclude(meta.date, false, m);
        } else
          await writeState("esle.state", {
            date: meta.date,
            found,
            mistakes: m,
            status: "playing",
          } satisfies Saved);
      }
    } catch {
      setSel([]);
      AccessibilityInfo.announceForAccessibility(s.offline);
    } finally {
      setBusy(false);
    }
  };

  if (failed) return <LoadError s={s} onRetry={load} />;
  const done = status !== "playing";
  const byCard = new Map<number, Found>();
  for (const f of found) {
    byCard.set(f.a, f);
    byCard.set(f.b, f);
  }
  const cards = meta?.cards ?? Array.from({ length: 12 }, (_, i) => ({ id: i, text: "" }));

  return (
    <GameFrame
      s={s}
      title={s.g.esle.name}
      subtitle={meta ? `${s.puzzle} #${meta.number}` : s.g.esle.tag}
      tint={colors.accent}
      stats={stats}
      statsLabels={["0", "1", "2", "3", "4", "5"]}
      statsOpen={statsOpen}
      onStatsOpen={setStatsOpen}
      help={
        <>
          <AppText>{s.esle.help1}</AppText>
          <AppText color="text2">{s.esle.help2}</AppText>
        </>
      }
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollBody}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={styles.mistakes}
          accessible
          accessibilityLabel={`${s.esle.mistakes}: ${mistakes} / ${ESLE_MAX_MISTAKES}`}
        >
          <AppText variant="caption" color="text2">
            {s.esle.mistakes}
          </AppText>
          {Array.from({ length: ESLE_MAX_MISTAKES }, (_, i) => (
            <View
              key={i}
              style={[
                styles.dot,
                {
                  borderColor: i < mistakes ? colors.warning : colors.borderStrong,
                  backgroundColor: i < mistakes ? colors.warning : "transparent",
                },
              ]}
            />
          ))}
        </View>
        <View style={styles.grid}>
          {cards.map((c) => {
            const f = byCard.get(c.id);
            return (
              <Card
                key={c.id}
                text={c.text}
                selected={sel.includes(c.id)}
                wrong={wrong.includes(c.id)}
                tone={f?.tone}
                disabled={!meta || !!f || done}
                onPress={() => void pick(c.id)}
              />
            );
          })}
        </View>
        {found.length > 0 ? (
          <View style={styles.pairs}>
            <AppText variant="label" color="text2">
              {s.esle.pairs}
            </AppText>
            {found.map((f) => (
              <View
                key={`${f.a}-${f.b}`}
                style={[
                  styles.pairRow,
                  {
                    borderRadius: radii.md,
                    backgroundColor: [colors.brandSoft, colors.accentSoft, colors.successSoft][f.tone % 3],
                  },
                ]}
              >
                <AppText variant="label" style={styles.flex}>
                  {`${meta?.cards[f.a]?.text} + ${meta?.cards[f.b]?.text}`}
                </AppText>
                <AppText variant="caption" color="text2">
                  {f.relation}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
        {done ? (
          <View style={styles.after}>
            <AppText variant="lead" style={styles.center}>
              {status === "won" ? s.esle.solved : s.esle.lost}
            </AppText>
            {meta ? (
              <ShareResult
                s={s}
                text={shareEsle({ number: meta.number, mistakes, solved: status === "won" })}
              />
            ) : null}
            {nextAt ? <Countdown nextAt={nextAt} label={s.next} /> : null}
          </View>
        ) : null}
      </ScrollView>
    </GameFrame>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { alignSelf: "stretch" },
  scrollBody: { gap: 16, paddingBottom: 40, maxWidth: 560, width: "100%", alignSelf: "center" },
  mistakes: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cardWrap: { width: "31.5%", flexGrow: 1 },
  card: {
    minHeight: 76,
    borderWidth: 2,
    paddingHorizontal: 8,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cardText: { textAlign: "center" },
  pairs: { gap: 8 },
  pairRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  after: { alignItems: "center", gap: 12 },
  center: { textAlign: "center" },
});
