import {
  displayKelime,
  type GameStats,
  KELIME_LENGTH,
  KELIME_MAX_GUESSES,
  type KelimeCell,
  type KelimeMeta,
  keyboardStates,
  recordResult,
  shareKelime,
  TR_KEYBOARD_ROWS,
} from "@ada/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Platform, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { AppText, GlassSurface, PressableScale, useToast } from "@/components";
import { haptic } from "@/lib/haptics";
import { useControlFill, useTheme, withAlpha } from "@/theme";
import { GameApiError, gamesApi } from "./api";
import { Countdown, GameFrame, LoadError, ShareResult, useGames } from "./core";
import { fmt } from "./i18n";
import { loadStats, readState, saveStats, writeState } from "./storage";

interface Row {
  guess: string;
  pattern: KelimeCell[];
}
interface Saved {
  date: string;
  rows: Row[];
  status: "playing" | "won" | "lost";
  answer?: string;
}

const persist = (v: Saved) => writeState("kelime.state", v);

function Tile({
  ch,
  state,
  size,
  index,
  reveal,
  win,
  label,
}: {
  ch: string;
  state?: KelimeCell;
  size: number;
  index: number;
  reveal: boolean;
  win: boolean;
  label: string;
}) {
  const { colors, radii, reducedMotion } = useTheme();
  const ctl = useControlFill();
  const rot = useSharedValue(0);
  const lift = useSharedValue(0);
  // The colour swaps at the half-turn, exactly while the tile is edge-on.
  const [shown, setShown] = useState<KelimeCell | undefined>(reveal && !reducedMotion ? undefined : state);
  useEffect(() => {
    if (!state) {
      setShown(undefined);
      return;
    }
    if (!reveal || reducedMotion) {
      setShown(state);
      return;
    }
    rot.value = withDelay(
      index * 120,
      withSequence(withTiming(90, { duration: 260 }), withTiming(0, { duration: 260 })),
    );
    const id = setTimeout(() => setShown(state), index * 120 + 260);
    return () => clearTimeout(id);
  }, [state, reveal, reducedMotion, index, rot]);
  useEffect(() => {
    if (win && !reducedMotion)
      lift.value = withDelay(
        index * 80,
        withSequence(withTiming(-10, { duration: 160 }), withTiming(0, { duration: 220 })),
      );
  }, [win, reducedMotion, index, lift]);
  const anim = useAnimatedStyle(() => ({
    transform: [{ perspective: 400 }, { rotateX: `${rot.value}deg` }, { translateY: lift.value }],
  }));
  const tone =
    shown === "hit"
      ? { bg: colors.brand, fg: colors.brandContrast, bd: colors.brand }
      : shown === "near"
        ? { bg: colors.accentSoft, fg: colors.accentText, bd: colors.accent }
        : shown === "miss"
          ? { bg: colors.bgSunken, fg: colors.text2, bd: colors.border }
          : { bg: ctl, fg: colors.text1, bd: ch ? colors.text2 : colors.borderStrong };
  return (
    <Animated.View
      accessible
      accessibilityLabel={label}
      style={[
        styles.tile,
        { width: size, height: size, backgroundColor: tone.bg, borderColor: tone.bd, borderRadius: radii.md },
        anim,
      ]}
    >
      <AppText variant="h2" style={{ color: tone.fg, fontSize: size * 0.5, lineHeight: size * 0.62 }}>
        {ch ? displayKelime(ch) : ""}
      </AppText>
      {shown === "hit" ? <View style={[styles.markBar, { backgroundColor: tone.fg }]} /> : null}
      {shown === "near" ? <View style={[styles.markDot, { backgroundColor: tone.fg }]} /> : null}
    </Animated.View>
  );
}

export default function KelimeScreen() {
  const { lang, s } = useGames();
  const { colors, radii } = useTheme();
  const keyFill = withAlpha(colors.text1, 0.08);
  const toast = useToast();
  const { width, height } = useWindowDimensions();
  const [meta, setMeta] = useState<KelimeMeta | null>(null);
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [cur, setCur] = useState("");
  const [status, setStatus] = useState<Saved["status"]>("playing");
  const [answer, setAnswer] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [revealRow, setRevealRow] = useState<number | null>(null);
  const [stats, setStats] = useState<GameStats | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [nextAt, setNextAt] = useState<string | null>(null);
  const curRef = useRef("");
  curRef.current = cur;

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [m, today, st] = await Promise.all([gamesApi.kelime(), gamesApi.today(), loadStats("kelime")]);
      setMeta(m);
      setNextAt(today.nextAt);
      setStats(st);
      const saved = await readState<Saved>("kelime.state");
      if (saved && saved.date === m.date) {
        setRows(saved.rows);
        setStatus(saved.status);
        setAnswer(saved.answer);
      } else await persist({ date: m.date, rows: [], status: "playing" });
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const say = useCallback(
    (message: string) => {
      toast.show({ message });
      AccessibilityInfo.announceForAccessibility(message);
    },
    [toast],
  );

  const submit = useCallback(async () => {
    if (!meta || busy || status !== "playing") return;
    const word = curRef.current;
    if ([...word].length !== KELIME_LENGTH) {
      haptic("warning");
      say(s.kelime.tooShort);
      return;
    }
    setBusy(true);
    try {
      const r = await gamesApi.kelimeGuess(word, meta.date);
      const nextRows = [...rows, { guess: r.guess, pattern: r.pattern }];
      setRows(nextRows);
      setRevealRow(nextRows.length - 1);
      setCur("");
      haptic("tap");
      AccessibilityInfo.announceForAccessibility(
        `${fmt(s.kelime.ann, { n: nextRows.length, w: displayKelime(r.guess) })}: ${r.pattern
          .map(
            (p, i) =>
              `${displayKelime(r.guess[i] ?? "")} ${p === "hit" ? s.kelime.hitL : p === "near" ? s.kelime.nearL : s.kelime.missL}`,
          )
          .join(", ")}`,
      );
      let next: Saved["status"] = "playing";
      let ans: string | undefined;
      if (r.solved) next = "won";
      else if (nextRows.length >= KELIME_MAX_GUESSES) {
        next = "lost";
        try {
          ans = (
            await gamesApi.kelimeReveal(
              nextRows.map((x) => x.guess),
              meta.date,
            )
          ).answer;
        } catch {
          ans = undefined;
        }
      }
      await persist({ date: meta.date, rows: nextRows, status: next, answer: ans });
      setTimeout(
        () => {
          setStatus(next);
          setAnswer(ans);
          setRevealRow(null);
          if (next === "won") {
            haptic("success");
            say(s.kelime.win[nextRows.length - 1] ?? s.kelime.win[0] ?? "");
          }
          if (next !== "playing") {
            setStats((prev) => {
              const upd = recordResult(
                prev ?? {
                  played: 0,
                  won: 0,
                  streak: 0,
                  maxStreak: 0,
                  lastPlayedDate: null,
                  dist: [0, 0, 0, 0, 0, 0],
                },
                meta.date,
                next === "won",
                next === "won" ? nextRows.length - 1 : null,
              );
              void saveStats("kelime", upd);
              return upd;
            });
            setTimeout(() => setStatsOpen(true), 900);
          }
        },
        5 * 120 + 560,
      );
    } catch (e) {
      haptic("warning");
      if (e instanceof GameApiError && e.status === 422)
        say(e.reason === "bad_length" ? s.kelime.tooShort : s.kelime.notInList);
      else say(s.offline);
    } finally {
      setBusy(false);
    }
  }, [meta, busy, status, rows, s, say]);

  const press = useCallback(
    (ch: string) => {
      if (status !== "playing" || busy || revealRow !== null) return;
      haptic("tap");
      setCur((c) => ([...c].length < KELIME_LENGTH ? c + ch : c));
    },
    [status, busy, revealRow],
  );
  const del = useCallback(() => {
    if (status === "playing" && !busy) setCur((c) => [...c].slice(0, -1).join(""));
  }, [status, busy]);

  // Hardware keyboard on web (Expo web preview, iPad/Android keyboards go through the same DOM on web only).
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Enter") void submit();
      else if (e.key === "Backspace") del();
      else if (e.key.length === 1) {
        const l = e.key === "I" ? (lang === "tr" ? "ı" : "i") : e.key.toLocaleLowerCase("tr-TR");
        if ("abcçdefgğhıijklmnoöprsştuüvyz".includes(l)) press(l);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [submit, del, press, lang]);

  const kb = useMemo(() => keyboardStates(rows.filter((_, i) => i !== revealRow)), [rows, revealRow]);

  if (failed) return <LoadError s={s} onRetry={load} />;
  const done = status !== "playing";
  // Board width follows the free height (6 rows + keyboard) and caps for tablets.
  const boardW = Math.max(200, Math.min(340, (height - 430) * 0.83, width - 32));
  const gap = 6;
  const size = (boardW - gap * 4) / 5;
  const keyW = Math.min(44, (Math.min(width, 520) - 32 - 20 - 10 * 4) / 11);
  const shareText = meta
    ? shareKelime({ number: meta.number, rows: rows.map((r) => r.pattern), solved: status === "won" })
    : "";

  const stateLabel = (p?: KelimeCell) =>
    p === "hit" ? s.kelime.hitL : p === "near" ? s.kelime.nearL : p === "miss" ? s.kelime.missL : "";

  return (
    <GameFrame
      s={s}
      title={s.g.kelime.name}
      subtitle={meta ? `${s.puzzle} #${meta.number}` : s.g.kelime.tag}
      tint={colors.brand}
      stats={
        stats ?? {
          played: 0,
          won: 0,
          streak: 0,
          maxStreak: 0,
          lastPlayedDate: null,
          dist: [0, 0, 0, 0, 0, 0],
        }
      }
      statsOpen={statsOpen}
      onStatsOpen={setStatsOpen}
      help={
        <>
          <AppText>{s.kelime.help1}</AppText>
          <AppText color="text2">{s.kelime.help2}</AppText>
          {(["hit", "near", "miss"] as const).map((k, i) => (
            <View key={k} style={styles.helpRow}>
              <Tile
                ch={"ada"[i] ?? "a"}
                state={k}
                size={40}
                index={0}
                reveal={false}
                win={false}
                label={s.kelime[k]}
              />
              <AppText>{s.kelime[k]}</AppText>
            </View>
          ))}
          <AppText color="text2">{s.kelime.help3}</AppText>
        </>
      }
    >
      <View style={{ gap }} accessibilityLabel={s.g.kelime.name}>
        {Array.from({ length: KELIME_MAX_GUESSES }, (_, r) => {
          const row = rows[r];
          const active = r === rows.length && !done;
          const letters = row ? [...row.guess] : active ? [...cur] : [];
          return (
            <View key={`r${r}`} style={[styles.row, { gap }]}>
              {Array.from({ length: KELIME_LENGTH }, (_, c) => {
                const ch = letters[c] ?? "";
                const st = row?.pattern[c];
                return (
                  <Tile
                    key={`c${c}`}
                    ch={ch}
                    state={st}
                    size={size}
                    index={c}
                    reveal={r === revealRow}
                    win={status === "won" && r === rows.length - 1}
                    label={
                      ch
                        ? `${fmt(s.kelime.cell, { n: c + 1 })}: ${displayKelime(ch)} ${stateLabel(st)}`.trim()
                        : `${fmt(s.kelime.cell, { n: c + 1 })}: ${s.kelime.empty}`
                    }
                  />
                );
              })}
            </View>
          );
        })}
      </View>

      {done ? (
        <View style={styles.after}>
          {status === "lost" && answer ? (
            <AppText variant="lead" style={styles.center}>
              {`${s.kelime.lose}: ${displayKelime(answer)}`}
            </AppText>
          ) : null}
          <ShareResult text={shareText} s={s} />
          {nextAt ? <Countdown nextAt={nextAt} label={s.next} /> : null}
        </View>
      ) : (
        <GlassSurface
          material="lite"
          interactive={false}
          radius={radii.xl}
          style={styles.kb}
          accessibilityLabel={s.kelime.keyboard}
        >
          {TR_KEYBOARD_ROWS.map((row, ri) => (
            <View key={row.join("")} style={styles.kbRow}>
              {ri === 2 ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={s.kelime.enter}
                  onPress={() => void submit()}
                  style={[
                    styles.key,
                    { width: keyW * 1.5, backgroundColor: colors.brand, borderRadius: radii.sm },
                  ]}
                >
                  <AppText variant="label" color="brandContrast">
                    {s.kelime.enter}
                  </AppText>
                </PressableScale>
              ) : null}
              {row.map((k) => {
                const st = kb[k];
                const bg =
                  st === "hit"
                    ? colors.brand
                    : st === "near"
                      ? colors.accentSoft
                      : st === "miss"
                        ? colors.border
                        : keyFill;
                const fg =
                  st === "hit"
                    ? "brandContrast"
                    : st === "near"
                      ? "accentText"
                      : st === "miss"
                        ? "text3"
                        : "text1";
                return (
                  <PressableScale
                    key={k}
                    accessibilityRole="button"
                    accessibilityLabel={`${displayKelime(k)} ${stateLabel(st)}`.trim()}
                    onPress={() => press(k)}
                    style={[
                      styles.key,
                      {
                        width: keyW,
                        backgroundColor: bg,
                        borderRadius: radii.sm,
                        borderWidth: st === "near" ? 2 : 0,
                        borderColor: colors.accent,
                      },
                    ]}
                  >
                    <AppText variant="label" color={fg}>
                      {displayKelime(k)}
                    </AppText>
                  </PressableScale>
                );
              })}
              {ri === 2 ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={s.kelime.del}
                  onPress={del}
                  style={[
                    styles.key,
                    { width: keyW * 1.5, backgroundColor: keyFill, borderRadius: radii.sm },
                  ]}
                >
                  <AppText variant="label">{"⌫"}</AppText>
                </PressableScale>
              ) : null}
            </View>
          ))}
        </GlassSurface>
      )}
    </GameFrame>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: "center", justifyContent: "center", borderWidth: 2 },
  markBar: { position: "absolute", bottom: 5, height: 3, width: "40%", borderRadius: 2, opacity: 0.85 },
  markDot: { position: "absolute", bottom: 4, height: 6, width: 6, borderRadius: 3, opacity: 0.85 },
  row: { flexDirection: "row" },
  center: { textAlign: "center" },
  helpRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  after: { alignItems: "center", gap: 12, marginTop: 8 },
  kb: { gap: 6, marginTop: "auto", alignItems: "center", width: "100%", maxWidth: 520, padding: 10 },
  kbRow: { flexDirection: "row", gap: 4, justifyContent: "center" },
  key: { height: 52, alignItems: "center", justifyContent: "center" },
});
