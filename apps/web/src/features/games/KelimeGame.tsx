"use client";

import { CornerDownLeft, Delete } from "lucide-react";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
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
} from "@/lib/shared-full";
import { GameApiError, gamesApi } from "./api";
import { Countdown, GameShell, LoadError, ShareResult } from "./GameShell";
import { fmt, gamesLang, gamesStrings } from "./i18n";
import { keyToLetter } from "./keys";
import { loadStats, readJson, saveStats, writeJson } from "./storage";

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

const persist = (next: Saved) => writeJson("kelime.state", next);

export function KelimeGame() {
  const locale = useLocale();
  const lang = gamesLang(locale);
  const s = gamesStrings(lang, locale);
  const [meta, setMeta] = useState<KelimeMeta | null>(null);
  const [failed, setFailed] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [cur, setCur] = useState("");
  const [status, setStatus] = useState<Saved["status"]>("playing");
  const [answer, setAnswer] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [revealRow, setRevealRow] = useState<number | null>(null);
  const [stats, setStats] = useState<GameStats>(() => loadStats("kelime"));
  const [statsOpen, setStatsOpen] = useState(false);
  const [nextAt, setNextAt] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [m, today] = await Promise.all([gamesApi.kelime(), gamesApi.today()]);
      setMeta(m);
      setNextAt(today.nextAt);
      const saved = readJson<Saved>("kelime.state");
      if (saved && saved.date === m.date) {
        setRows(saved.rows);
        setStatus(saved.status);
        setAnswer(saved.answer);
        if (saved.status !== "playing") setStatsOpen(false);
      } else {
        writeJson("kelime.state", { date: m.date, rows: [], status: "playing" } satisfies Saved);
      }
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const say = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const finish = useCallback((date: string, won: boolean, tries: number) => {
    setStats((prev) => {
      const next = recordResult(prev, date, won, won ? tries - 1 : null);
      saveStats("kelime", next);
      return next;
    });
  }, []);

  const submit = useCallback(async () => {
    if (!meta || busy || status !== "playing") return;
    if (cur.length !== KELIME_LENGTH) {
      setShake(true);
      say(s.kelime.tooShort);
      setTimeout(() => setShake(false), 400);
      return;
    }
    setBusy(true);
    try {
      const r = await gamesApi.kelimeGuess(cur, meta.date);
      const nextRows = [...rows, { guess: r.guess, pattern: r.pattern }];
      setRows(nextRows);
      setRevealRow(nextRows.length - 1);
      setCur("");
      setAnnounce(
        `${fmt(s.kelime.ann, { n: nextRows.length, w: displayKelime(r.guess) })}: ${r.pattern
          .map(
            (p, i) =>
              `${displayKelime(r.guess[i] ?? "")} ${p === "hit" ? s.kelime.hitL : p === "near" ? s.kelime.nearL : s.kelime.missL}`,
          )
          .join(", ")}`,
      );
      let nextStatus: Saved["status"] = "playing";
      let ans: string | undefined;
      if (r.solved) nextStatus = "won";
      else if (nextRows.length >= KELIME_MAX_GUESSES) {
        nextStatus = "lost";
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
      // Let the flip play before the verdict shows.
      const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 5 * 120 + 560;
      setTimeout(() => {
        setStatus(nextStatus);
        setAnswer(ans);
        if (nextStatus === "won") say(s.kelime.win[nextRows.length - 1] ?? s.kelime.win[0] ?? "");
        if (nextStatus !== "playing") {
          finish(meta.date, nextStatus === "won", nextRows.length);
          setTimeout(() => setStatsOpen(true), 900);
        }
        setRevealRow(null);
      }, delay);
      persist({ date: meta.date, rows: nextRows, status: nextStatus, answer: ans });
    } catch (e) {
      if (e instanceof GameApiError && e.status === 422) {
        say(e.reason === "bad_length" ? s.kelime.tooShort : s.kelime.notInList);
        setShake(true);
        setTimeout(() => setShake(false), 400);
      } else say(s.offline);
    } finally {
      setBusy(false);
    }
  }, [meta, busy, status, cur, rows, say, s, finish]);

  const press = useCallback(
    (ch: string) => {
      if (status !== "playing" || busy || revealRow !== null) return;
      setCur((c) => (c.length < KELIME_LENGTH ? c + ch : c));
    },
    [status, busy, revealRow],
  );
  const del = useCallback(() => {
    if (status === "playing" && !busy) setCur((c) => [...c].slice(0, -1).join(""));
  }, [status, busy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t && (t.closest("[role=dialog]") || t.tagName === "INPUT")) return;
      if (e.key === "Enter") {
        // A focused key button handles its own Enter press.
        if (t?.tagName === "BUTTON") return;
        e.preventDefault();
        void submit();
      } else if (e.key === "Backspace") {
        e.preventDefault();
        del();
      } else {
        const l = keyToLetter(e.key, lang === "tr");
        if (l) press(l);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [submit, del, press, lang]);

  const kb = useMemo(() => keyboardStates(rows.filter((_, i) => i !== revealRow)), [rows, revealRow]);
  const grid = useMemo(() => Array.from({ length: KELIME_MAX_GUESSES }, (_, i) => i), []);

  if (failed) return <LoadError s={s} onRetry={load} />;
  const done = status !== "playing";
  const shareText = meta
    ? shareKelime({ number: meta.number, rows: rows.map((r) => r.pattern), solved: status === "won" })
    : "";

  return (
    <GameShell
      s={s}
      title={s.g.kelime.name}
      subtitle={meta ? `${s.puzzle} #${meta.number}` : s.g.kelime.tag}
      stats={stats}
      statsOpen={statsOpen}
      onStatsOpen={setStatsOpen}
      help={
        <>
          <p>{s.kelime.help1}</p>
          <p>{s.kelime.help2}</p>
          <ul className="flex flex-col gap-2">
            {(["hit", "near", "miss"] as const).map((k, i) => (
              <li key={k} className="flex items-center gap-3">
                <span data-state={k} className="g-tile size-11 text-lg">
                  {displayKelime("ada"[i] ?? "a")}
                </span>
                <span className="text-text-1">{s.kelime[k]}</span>
              </li>
            ))}
          </ul>
          <p>{s.kelime.help3}</p>
        </>
      }
    >
      <div className="relative">
        <div aria-live="polite" className="sr-only">
          {announce}
        </div>
        <div
          role="status"
          className={cn(
            "pointer-events-none absolute inset-x-0 -top-2 z-10 mx-auto w-fit rounded-pill bg-text-1 px-4 py-2 text-sm font-semibold text-bg shadow-e3 transition-opacity duration-[var(--ada-dur-base)]",
            toast ? "opacity-100" : "opacity-0",
          )}
        >
          {toast}
        </div>
        <ol
          aria-label={s.g.kelime.name}
          className="mx-auto flex flex-col gap-1.5"
          // Board + keyboard stay on one screen: width follows the viewport height (clamped 220-340px).
          style={{ width: "clamp(220px, calc((100dvh - 520px) * 0.8333), 340px)", maxWidth: "100%" }}
        >
          {grid.map((r) => {
            const row = rows[r];
            const active = r === rows.length && !done;
            const letters = row ? [...row.guess] : active ? [...cur] : [];
            return (
              <li
                key={r}
                aria-label={fmt(s.kelime.row, { n: r + 1 })}
                className="g-row grid grid-cols-5 gap-1.5"
                data-shake={active && shake ? "true" : undefined}
              >
                {Array.from({ length: KELIME_LENGTH }, (_, c) => {
                  const ch = letters[c];
                  const st = row?.pattern[c];
                  const label = ch
                    ? `${displayKelime(ch)}${st ? ` ${st === "hit" ? s.kelime.hitL : st === "near" ? s.kelime.nearL : s.kelime.missL}` : ""}`
                    : s.kelime.empty;
                  return (
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: five fixed positions
                      key={c}
                      className="g-tile text-[clamp(20px,5.2dvh,34px)]"
                      style={{ "--i": c } as React.CSSProperties}
                      data-state={st}
                      data-filled={!row && ch ? "true" : undefined}
                      data-reveal={r === revealRow ? "true" : undefined}
                      data-win={status === "won" && r === rows.length - 1 ? "true" : undefined}
                    >
                      <span aria-hidden>{ch ? displayKelime(ch) : ""}</span>
                      <span className="sr-only">{label}</span>
                    </div>
                  );
                })}
              </li>
            );
          })}
        </ol>
      </div>

      {done ? (
        <div className="mt-6 flex flex-col items-center gap-3">
          {status === "lost" && answer ? (
            <p className="ada-t-lead text-center">
              {s.kelime.lose}: <span className="tracking-wider">{displayKelime(answer)}</span>
            </p>
          ) : null}
          <ShareResult text={shareText} s={s} />
          {nextAt ? <Countdown nextAt={nextAt} label={s.next} /> : null}
        </div>
      ) : (
        <fieldset className="m-0 mx-auto mt-6 flex w-full min-w-0 max-w-[520px] flex-col gap-1.5 border-0 p-0">
          <legend className="sr-only">{s.kelime.keyboard}</legend>
          {TR_KEYBOARD_ROWS.map((row, ri) => (
            <div key={row.join("")} className="flex justify-center gap-1">
              {ri === 2 ? (
                <button
                  type="button"
                  className="g-key flex-[1.6] px-1 text-[0.8125rem]"
                  aria-label={s.kelime.enter}
                  onClick={() => void submit()}
                >
                  <CornerDownLeft className="mx-auto size-5" aria-hidden />
                </button>
              ) : null}
              {row.map((k) => (
                <button
                  key={k}
                  type="button"
                  data-state={kb[k]}
                  className="g-key min-w-0 flex-1"
                  aria-label={`${displayKelime(k)}${kb[k] ? ` ${kb[k] === "hit" ? s.kelime.hitL : kb[k] === "near" ? s.kelime.nearL : s.kelime.missL}` : ""}`}
                  onClick={() => press(k)}
                >
                  {displayKelime(k)}
                </button>
              ))}
              {ri === 2 ? (
                <button
                  type="button"
                  className="g-key flex-[1.6] px-1"
                  aria-label={s.kelime.del}
                  onClick={del}
                >
                  <Delete className="mx-auto size-5" aria-hidden />
                </button>
              ) : null}
            </div>
          ))}
        </fieldset>
      )}
    </GameShell>
  );
}
