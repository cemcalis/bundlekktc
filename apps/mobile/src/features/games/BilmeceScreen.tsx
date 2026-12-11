import { type BilmeceMeta, type GameStats, recordResult, shareBilmece } from "@ada/shared";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { AppText, Button, GlassSurface, PressableScale } from "@/components";
import { useNav } from "@/features/common/nav";
import { haptic } from "@/lib/haptics";
import { useControlFill, useTheme, withAlpha } from "@/theme";
import { gamesApi } from "./api";
import { Countdown, GameFrame, LoadError, ShareResult, useGames } from "./core";
import { fmt } from "./i18n";
import { loadStats, readState, saveStats, writeState } from "./storage";

interface Answered {
  choice: number;
  correct: boolean;
  correctChoice: number;
  storyPath: string | null;
}
interface Saved {
  date: string;
  answers: (Answered | null)[];
}
const EMPTY: GameStats = {
  played: 0,
  won: 0,
  streak: 0,
  maxStreak: 0,
  lastPlayedDate: null,
  dist: [0, 0, 0, 0, 0, 0],
};

export default function BilmeceScreen() {
  const { lang, s } = useGames();
  const { colors, radii } = useTheme();
  const ctl = useControlFill();
  const nav = useNav();
  const [meta, setMeta] = useState<BilmeceMeta | null>(null);
  const [failed, setFailed] = useState<"error" | "news" | null>(null);
  const [answers, setAnswers] = useState<(Answered | null)[]>([]);
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<GameStats>(EMPTY);
  const [statsOpen, setStatsOpen] = useState(false);
  const [nextAt, setNextAt] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);

  const load = useCallback(async () => {
    setFailed(null);
    try {
      const [today, st] = await Promise.all([gamesApi.today(), loadStats("bilmece")]);
      setNextAt(today.nextAt);
      setStats(st);
      if (!today.games.find((g) => g.id === "bilmece")?.available) {
        setFailed("news");
        return;
      }
      const m = await gamesApi.bilmece(lang);
      setMeta(m);
      const saved = await readState<Saved>("bilmece.state");
      setAnswers(saved && saved.date === m.date ? saved.answers : m.questions.map(() => null));
    } catch {
      setFailed("error");
    }
  }, [lang]);
  useEffect(() => {
    void load();
  }, [load]);

  const total = meta?.questions.length ?? 5;
  const doneCount = answers.filter(Boolean).length;
  const finished = !!meta && doneCount === total;
  const index = Math.min(doneCount, total - 1);
  const shown = viewing ?? index;
  const q = meta?.questions[shown];
  const a = answers[shown] ?? null;

  const answer = async (choice: number) => {
    if (!meta || busy || a) return;
    setBusy(true);
    try {
      const r = await gamesApi.bilmeceAnswer(shown, choice, meta.date);
      haptic(r.correct ? "success" : "warning");
      const next = answers.map((x, i) =>
        i === shown
          ? { choice, correct: r.correct, correctChoice: r.correctChoice, storyPath: r.storyPath }
          : x,
      );
      setAnswers(next);
      setViewing(shown);
      await writeState("bilmece.state", { date: meta.date, answers: next } satisfies Saved);
      if (next.every(Boolean)) {
        const score = next.filter((x) => x?.correct).length;
        setStats((prev) => {
          const upd = recordResult(prev, meta.date, score >= 3, Math.min(score, 5));
          void saveStats("bilmece", upd);
          return upd;
        });
      }
    } catch {
      /* stays unanswered; tap again */
    } finally {
      setBusy(false);
    }
  };

  if (failed === "error") return <LoadError s={s} onRetry={load} />;
  const score = answers.filter((x) => x?.correct).length;
  const openStory = (path: string) => {
    const ref = path.split("/").pop() ?? "";
    nav.router.push({ pathname: "/story/[ref]", params: { ref } });
  };

  return (
    <GameFrame
      s={s}
      title={s.g.bilmece.name}
      subtitle={meta ? `${s.puzzle} #${meta.number}` : s.g.bilmece.tag}
      tint={colors.info}
      stats={stats}
      statsLabels={["0", "1", "2", "3", "4", "5"]}
      statsOpen={statsOpen}
      onStatsOpen={setStatsOpen}
      help={
        <>
          <AppText>{s.bilmece.help1}</AppText>
          <AppText color="text2">{s.bilmece.help2}</AppText>
        </>
      }
    >
      {failed === "news" ? (
        <AppText color="text2" style={styles.center}>
          {s.notEnoughNews}
        </AppText>
      ) : !meta || !q ? null : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.dots}>
            {meta.questions.map((mq, i) => {
              const r = answers[i];
              return (
                <PressableScale
                  key={mq.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${s.bilmece.question} ${i + 1}`}
                  accessibilityState={{ selected: i === shown, disabled: !r && i !== index }}
                  disabled={!r && i !== index}
                  onPress={() => setViewing(i)}
                  style={[
                    styles.dot,
                    {
                      borderColor: r ? (r.correct ? colors.success : colors.warning) : colors.borderStrong,
                      backgroundColor: r
                        ? r.correct
                          ? colors.successSoft
                          : colors.warningSoft
                        : "transparent",
                      borderWidth: i === shown ? 3 : 2,
                    },
                  ]}
                >
                  <AppText variant="label" color={r ? (r.correct ? "success" : "warning") : "text2"}>
                    {String(i + 1)}
                  </AppText>
                </PressableScale>
              );
            })}
          </View>

          <GlassSurface material="lite" interactive={false} radius={radii.xl} style={styles.card}>
            <AppText variant="label" color="brandSoftText" accessibilityRole="header">
              {s.bilmece.q[q.kind]}
            </AppText>
            {q.headlines.map((h, i) => (
              <View
                key={h}
                style={[
                  styles.headline,
                  { backgroundColor: withAlpha(colors.text1, 0.07), borderRadius: radii.md },
                ]}
              >
                <AppText variant="cardTitle">{q.headlines.length > 1 ? `${i + 1}. ${h}` : h}</AppText>
              </View>
            ))}
            <View style={styles.choices}>
              {q.choices.map((c, i) => {
                const result = a ? (i === a.correctChoice ? "right" : i === a.choice ? "wrong" : null) : null;
                return (
                  <PressableScale
                    key={c}
                    accessibilityRole="button"
                    accessibilityLabel={`${c}${result ? ` (${result === "right" ? s.bilmece.correct : s.bilmece.wrong})` : ""}`}
                    disabled={!!a || busy}
                    onPress={() => void answer(i)}
                    style={[
                      styles.choice,
                      {
                        borderRadius: radii.lg,
                        borderColor:
                          result === "right"
                            ? colors.success
                            : result === "wrong"
                              ? colors.warning
                              : colors.border,
                        backgroundColor:
                          result === "right"
                            ? colors.successSoft
                            : result === "wrong"
                              ? colors.warningSoft
                              : ctl,
                      },
                    ]}
                  >
                    <AppText variant="label">{c}</AppText>
                  </PressableScale>
                );
              })}
            </View>
            {a ? (
              <View style={styles.verdict} accessibilityLiveRegion="polite">
                <AppText variant="lead" color={a.correct ? "success" : "warning"}>
                  {a.correct ? s.bilmece.correct : s.bilmece.wrong}
                </AppText>
                <View style={styles.verdictActions}>
                  {a.storyPath ? (
                    <PressableScale
                      accessibilityRole="link"
                      accessibilityLabel={s.bilmece.readStory}
                      onPress={() => openStory(a.storyPath as string)}
                      style={styles.link}
                    >
                      <AppText variant="label" color="brand">
                        {s.bilmece.readStory}
                      </AppText>
                    </PressableScale>
                  ) : null}
                  {shown < total - 1 ? (
                    <Button label={s.bilmece.nextQ} onPress={() => setViewing(null)} />
                  ) : finished ? (
                    <Button label={s.bilmece.seeResult} onPress={() => setStatsOpen(true)} />
                  ) : null}
                </View>
              </View>
            ) : null}
          </GlassSurface>

          {finished ? (
            <View style={styles.after}>
              <AppText variant="lead">{fmt(s.bilmece.scoreLine, { n: score, t: total })}</AppText>
              <ShareResult
                s={s}
                text={shareBilmece({ number: meta.number, results: answers.map((x) => !!x?.correct) })}
              />
              {nextAt ? <Countdown nextAt={nextAt} label={s.next} /> : null}
            </View>
          ) : null}
        </ScrollView>
      )}
    </GameFrame>
  );
}

const styles = StyleSheet.create({
  scroll: { alignSelf: "stretch" },
  body: { gap: 16, paddingBottom: 40, maxWidth: 560, width: "100%", alignSelf: "center" },
  center: { textAlign: "center" },
  dots: { flexDirection: "row", justifyContent: "center", gap: 8 },
  dot: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  card: { padding: 18, gap: 12 },
  headline: { padding: 12 },
  choices: { gap: 8 },
  choice: { minHeight: 52, borderWidth: 2, paddingHorizontal: 16, justifyContent: "center" },
  verdict: { gap: 10 },
  verdictActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 12,
    flexWrap: "wrap",
  },
  link: { minHeight: 44, justifyContent: "center" },
  after: { alignItems: "center", gap: 12 },
});
