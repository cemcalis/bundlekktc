"use client";

import { useLocale } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { type BilmeceMeta, type GameStats, recordResult, shareBilmece } from "@/lib/shared-full";
import { gamesApi } from "./api";
import { Countdown, GameShell, LoadError, ShareResult } from "./GameShell";
import { fmt, gamesLang, gamesStrings } from "./i18n";
import { loadStats, readJson, saveStats, writeJson } from "./storage";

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

export function BilmeceGame() {
  const locale = useLocale();
  const lang = gamesLang(locale);
  const s = gamesStrings(lang, locale);
  const [meta, setMeta] = useState<BilmeceMeta | null>(null);
  const [failed, setFailed] = useState<"error" | "news" | null>(null);
  const [answers, setAnswers] = useState<(Answered | null)[]>([]);
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<GameStats>(() => loadStats("bilmece"));
  const [statsOpen, setStatsOpen] = useState(false);
  const [nextAt, setNextAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(null);
    try {
      const today = await gamesApi.today();
      setNextAt(today.nextAt);
      if (!today.games.find((g) => g.id === "bilmece")?.available) {
        setFailed("news");
        return;
      }
      const m = await gamesApi.bilmece(lang);
      setMeta(m);
      const saved = readJson<Saved>("bilmece.state");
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
  // Lets people read the verdict of the question they just answered before moving on.
  const [viewing, setViewing] = useState<number | null>(null);
  const shown = viewing ?? index;
  const q = meta?.questions[shown];
  const a = answers[shown] ?? null;

  const answer = async (choice: number) => {
    if (!meta || busy || a) return;
    setBusy(true);
    try {
      const r = await gamesApi.bilmeceAnswer(shown, choice, meta.date);
      const next = answers.map((x, i) =>
        i === shown
          ? { choice, correct: r.correct, correctChoice: r.correctChoice, storyPath: r.storyPath }
          : x,
      );
      setAnswers(next);
      setViewing(shown);
      writeJson("bilmece.state", { date: meta.date, answers: next } satisfies Saved);
      if (next.every(Boolean)) {
        const score = next.filter((x) => x?.correct).length;
        setStats((prev) => {
          const upd = recordResult(prev, meta.date, score >= 3, Math.min(score, 5));
          saveStats("bilmece", upd);
          return upd;
        });
      }
    } catch {
      /* stays unanswered; the user can tap again */
    } finally {
      setBusy(false);
    }
  };

  if (failed === "error") return <LoadError s={s} onRetry={load} />;
  const score = answers.filter((x) => x?.correct).length;

  return (
    <GameShell
      s={s}
      title={s.g.bilmece.name}
      subtitle={meta ? `${s.puzzle} #${meta.number}` : s.g.bilmece.tag}
      stats={stats}
      statsOpen={statsOpen}
      onStatsOpen={setStatsOpen}
      statsLabels={["0", "1", "2", "3", "4", "5"]}
      help={
        <>
          <p>{s.bilmece.help1}</p>
          <p>{s.bilmece.help2}</p>
        </>
      }
    >
      {failed === "news" ? (
        <p role="status" className="ada-t-body py-10 text-center text-text-2">
          {s.notEnoughNews}
        </p>
      ) : !meta || !q ? (
        <div className="h-64 animate-pulse rounded-xl bg-skeleton-base" aria-hidden />
      ) : (
        <>
          <ol className="mb-4 flex justify-center gap-2" aria-label={s.bilmece.question}>
            {meta.questions.map((mq, i) => {
              const r = answers[i];
              return (
                <li key={mq.id}>
                  <button
                    type="button"
                    aria-label={`${s.bilmece.question} ${i + 1}`}
                    aria-current={i === shown}
                    disabled={!r && i !== index}
                    onClick={() => setViewing(i)}
                    className={cn(
                      "size-9 rounded-pill border-2 text-sm font-bold tabular-nums transition-colors",
                      r?.correct && "border-success bg-success-soft text-success",
                      r && !r.correct && "border-warning bg-warning-soft text-warning",
                      !r && "border-border-strong text-text-2",
                      i === shown && "ring-2 ring-brand ring-offset-2 ring-offset-bg",
                    )}
                  >
                    {i + 1}
                  </button>
                </li>
              );
            })}
          </ol>

          <section aria-labelledby="bq" className="rounded-xl ada-card p-5 shadow-e1">
            <h2 id="bq" className="ada-t-label mb-3 text-brand-soft-text">
              {s.bilmece.q[q.kind]}
            </h2>
            <div className="flex flex-col gap-2">
              {q.headlines.map((h, i) => (
                <blockquote key={h} lang="tr" className="ada-t-card-title rounded-lg bg-bg-sunken p-3">
                  {q.headlines.length > 1 ? (
                    <span className="ada-t-label me-2 text-text-3">{i + 1}.</span>
                  ) : null}
                  {h}
                </blockquote>
              ))}
            </div>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {q.choices.map((c, i) => {
                const result = a
                  ? i === a.correctChoice
                    ? "right"
                    : i === a.choice
                      ? "wrong"
                      : undefined
                  : undefined;
                return (
                  <li key={c}>
                    <button
                      type="button"
                      disabled={!!a || busy}
                      onClick={() => void answer(i)}
                      data-result={result}
                      className="g-choice ada-press min-h-12 w-full rounded-lg border-2 border-border bg-surface px-4 text-start text-[1rem] font-semibold disabled:opacity-100"
                    >
                      {c}
                      {result ? (
                        <span className="sr-only">
                          {" "}
                          ({result === "right" ? s.bilmece.correct : s.bilmece.wrong})
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
            {a ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3" role="status">
                <p className={cn("ada-t-lead", a.correct ? "text-success" : "text-warning")}>
                  {a.correct ? s.bilmece.correct : s.bilmece.wrong}
                </p>
                <div className="flex gap-2">
                  {a.storyPath ? (
                    <Link
                      href={a.storyPath}
                      className="ada-t-body-sm self-center font-semibold text-brand underline-offset-2 hover:underline"
                    >
                      {s.bilmece.readStory}
                    </Link>
                  ) : null}
                  {shown < total - 1 ? (
                    <Button size="sm" onClick={() => setViewing(null)}>
                      {s.bilmece.nextQ}
                    </Button>
                  ) : finished ? (
                    <Button size="sm" onClick={() => setStatsOpen(true)}>
                      {s.bilmece.seeResult}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>

          {finished ? (
            <div className="mt-6 flex flex-col items-center gap-3">
              <p className="ada-t-lead">{fmt(s.bilmece.scoreLine, { n: score, t: total })}</p>
              <ShareResult
                s={s}
                text={shareBilmece({ number: meta.number, results: answers.map((x) => !!x?.correct) })}
              />
              {nextAt ? <Countdown nextAt={nextAt} label={s.next} /> : null}
            </div>
          ) : null}
        </>
      )}
    </GameShell>
  );
}
