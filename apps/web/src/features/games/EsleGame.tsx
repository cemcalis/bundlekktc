"use client";

import { useLocale } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ESLE_MAX_MISTAKES,
  ESLE_PAIRS,
  type EsleMeta,
  type GameStats,
  recordResult,
  shareEsle,
} from "@/lib/shared-full";
import { GameApiError, gamesApi } from "./api";
import { Countdown, GameShell, LoadError, ShareResult } from "./GameShell";
import { gamesLang, gamesStrings } from "./i18n";
import { loadStats, readJson, saveStats, writeJson } from "./storage";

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

export function EsleGame() {
  const locale = useLocale();
  const lang = gamesLang(locale);
  const s = gamesStrings(lang, locale);
  const [meta, setMeta] = useState<EsleMeta | null>(null);
  const [failed, setFailed] = useState(false);
  const [found, setFound] = useState<Found[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [status, setStatus] = useState<Saved["status"]>("playing");
  const [sel, setSel] = useState<number[]>([]);
  const [wrong, setWrong] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [stats, setStats] = useState<GameStats>(() => loadStats("esle"));
  const [statsOpen, setStatsOpen] = useState(false);
  const [nextAt, setNextAt] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const relations = useRef(new Map<string, number>());

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [m, today] = await Promise.all([gamesApi.esle(), gamesApi.today()]);
      setMeta(m);
      setNextAt(today.nextAt);
      const saved = readJson<Saved>("esle.state");
      if (saved && saved.date === m.date) {
        setFound(saved.found);
        setMistakes(saved.mistakes);
        setStatus(saved.status);
      } else
        writeJson("esle.state", { date: m.date, found: [], mistakes: 0, status: "playing" } satisfies Saved);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const conclude = useCallback((date: string, won: boolean, m: number) => {
    setStats((prev) => {
      const next = recordResult(prev, date, won, won ? Math.min(m, ESLE_MAX_MISTAKES) : null);
      saveStats("esle", next);
      return next;
    });
    setTimeout(() => setStatsOpen(true), 900);
  }, []);

  const pick = useCallback(
    async (id: number) => {
      if (!meta || busy || status !== "playing" || found.some((f) => f.a === id || f.b === id)) return;
      if (sel.includes(id)) {
        setSel(sel.filter((x) => x !== id));
        return;
      }
      const next = [...sel, id];
      if (next.length < 2) {
        setSel(next);
        return;
      }
      setSel(next);
      setBusy(true);
      const [a, b] = next as [number, number];
      try {
        const r = await gamesApi.esleCheck(a, b, meta.date, lang);
        if (r.match) {
          const rel = r.relation ?? "";
          if (!relations.current.has(rel)) relations.current.set(rel, relations.current.size % 3);
          const nf = [...found, { a, b, relation: rel, tone: relations.current.get(rel) ?? 0 }];
          const won = nf.length === ESLE_PAIRS;
          const st = won ? "won" : "playing";
          setFound(nf);
          setStatus(st);
          setSel([]);
          setLive(`${s.esle.pairOf}: ${rel}`);
          writeJson("esle.state", { date: meta.date, found: nf, mistakes, status: st } satisfies Saved);
          if (won) conclude(meta.date, true, mistakes);
        } else {
          const m = mistakes + 1;
          const lost = m >= ESLE_MAX_MISTAKES;
          setWrong([a, b]);
          setMistakes(m);
          setLive(s.esle.wrong);
          setTimeout(() => {
            setWrong([]);
            setSel([]);
          }, 420);
          if (lost) {
            setStatus("lost");
            writeJson("esle.state", { date: meta.date, found, mistakes: m, status: "lost" } satisfies Saved);
            try {
              const rv = await gamesApi.esleReveal(m, meta.date, lang);
              const all: Found[] = rv.pairs.map((p) => {
                if (!relations.current.has(p.relation))
                  relations.current.set(p.relation, relations.current.size % 3);
                return { a: p.a, b: p.b, relation: p.relation, tone: relations.current.get(p.relation) ?? 0 };
              });
              setFound(all);
              writeJson("esle.state", {
                date: meta.date,
                found: all,
                mistakes: m,
                status: "lost",
              } satisfies Saved);
            } catch {
              /* the verdict stands even if the reveal fails */
            }
            conclude(meta.date, false, m);
          } else
            writeJson("esle.state", {
              date: meta.date,
              found,
              mistakes: m,
              status: "playing",
            } satisfies Saved);
        }
      } catch (e) {
        setSel([]);
        setLive(e instanceof GameApiError ? s.offline : s.offline);
      } finally {
        setBusy(false);
      }
    },
    [meta, busy, status, found, sel, mistakes, lang, s, conclude],
  );

  if (failed) return <LoadError s={s} onRetry={load} />;
  const done = status !== "playing";
  const byCard = new Map<number, Found>();
  for (const f of found) {
    byCard.set(f.a, f);
    byCard.set(f.b, f);
  }
  const shareText = meta ? shareEsle({ number: meta.number, mistakes, solved: status === "won" }) : "";

  return (
    <GameShell
      s={s}
      title={s.g.esle.name}
      subtitle={meta ? `${s.puzzle} #${meta.number}` : s.g.esle.tag}
      stats={stats}
      statsOpen={statsOpen}
      onStatsOpen={setStatsOpen}
      statsLabels={["0", "1", "2", "3", "4", "5"]}
      help={
        <>
          <p>{s.esle.help1}</p>
          <p>{s.esle.help2}</p>
        </>
      }
    >
      <div aria-live="polite" className="sr-only">
        {live}
      </div>
      <p className="ada-t-body-sm mb-3 flex items-center justify-center gap-2 text-text-2">
        {s.esle.mistakes}
        <span className="flex gap-1.5" role="img" aria-label={`${mistakes} / ${ESLE_MAX_MISTAKES}`}>
          {Array.from({ length: ESLE_MAX_MISTAKES }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed-size indicator
              key={i}
              className={`size-3 rounded-pill border-2 ${i < mistakes ? "border-warning bg-warning" : "border-border-strong"}`}
            />
          ))}
        </span>
      </p>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {(meta?.cards ?? Array.from({ length: 12 }, (_, i) => ({ id: i, text: "" }))).map((c) => {
          const f = byCard.get(c.id);
          return (
            <li key={c.id}>
              <button
                type="button"
                className="g-card flex size-full items-center justify-center text-[0.9375rem] leading-tight [overflow-wrap:break-word] sm:text-[1rem]"
                disabled={!meta || !!f || done}
                aria-pressed={sel.includes(c.id)}
                data-selected={sel.includes(c.id) ? "true" : undefined}
                data-wrong={wrong.includes(c.id) ? "true" : undefined}
                data-tone={f ? f.tone : undefined}
                lang="tr"
                onClick={() => void pick(c.id)}
              >
                {c.text}
              </button>
            </li>
          );
        })}
      </ul>

      {found.length > 0 ? (
        <section className="mt-6" aria-label={s.esle.pairs}>
          <h2 className="ada-t-label mb-2 text-text-2">{s.esle.pairs}</h2>
          <ul className="flex flex-col gap-1.5">
            {found.map((f) => (
              <li
                key={`${f.a}-${f.b}`}
                data-tone={f.tone}
                className="g-card flex min-h-0 items-center justify-between gap-3 text-start text-sm"
              >
                <span lang="tr" className="font-semibold">
                  {meta?.cards[f.a]?.text} + {meta?.cards[f.b]?.text}
                </span>
                <span className="text-xs font-medium opacity-90">{f.relation}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {done ? (
        <div className="mt-6 flex flex-col items-center gap-3">
          <p className="ada-t-lead text-center">{status === "won" ? s.esle.solved : s.esle.lost}</p>
          <ShareResult text={shareText} s={s} />
          {nextAt ? <Countdown nextAt={nextAt} label={s.next} /> : null}
        </div>
      ) : null}
    </GameShell>
  );
}
