"use client";

import { Flame, Grid2x2Check, type LucideIcon, Newspaper, SpellCheck } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { type GameId, type GamesToday, kktcDateKey, liveStreak } from "@/lib/shared-full";
import { gamesApi } from "./api";
import { Countdown } from "./GameShell";
import { gamesLang, gamesStrings } from "./i18n";
import { loadStats, readJson } from "./storage";

const ICON: Record<GameId, LucideIcon> = { kelime: SpellCheck, esle: Grid2x2Check, bilmece: Newspaper };
const ORDER: GameId[] = ["kelime", "esle", "bilmece"];

interface Local {
  streak: number;
  doneToday: boolean;
}

/** The three cards; works with the API down (links stay), enriched with today's number, streaks and countdown. */
export function GamesHub() {
  const locale = useLocale();
  const s = gamesStrings(gamesLang(locale), locale);
  const [today, setToday] = useState<GamesToday | null>(null);
  const [local, setLocal] = useState<Record<GameId, Local> | null>(null);

  useEffect(() => {
    let live = true;
    gamesApi
      .today()
      .then((t) => live && setToday(t))
      .catch(() => undefined);
    const day = kktcDateKey();
    const read = (g: GameId): Local => {
      const st = loadStats(g);
      return { streak: liveStreak(st, day), doneToday: st.lastPlayedDate === day };
    };
    setLocal({ kelime: read("kelime"), esle: read("esle"), bilmece: read("bilmece") });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {ORDER.map((id) => {
          const Icon = ICON[id];
          const card = today?.games.find((g) => g.id === id);
          const off = card && !card.available;
          const l = local?.[id];
          const started = readJsonSafe(id);
          return (
            <li key={id}>
              <Link
                href={`/oyunlar/${id}`}
                aria-disabled={off || undefined}
                className="ada-lift ada-press flex h-full flex-col gap-4 rounded-xl ada-card p-5 shadow-e1 aria-disabled:opacity-70"
              >
                <span className="flex items-center justify-between">
                  <span className="inline-flex size-12 items-center justify-center rounded-lg bg-brand-soft text-brand-soft-text">
                    <Icon className="size-6" aria-hidden />
                  </span>
                  {l && l.streak > 0 ? (
                    <span className="ada-t-label inline-flex items-center gap-1 rounded-pill bg-accent-soft px-2.5 py-1 text-accent-text">
                      <Flame className="size-3.5" aria-hidden />
                      {s.streak} {l.streak}
                    </span>
                  ) : null}
                </span>
                <span>
                  <span className="ada-t-h2 block">{s.g[id].name}</span>
                  <span className="ada-t-body-sm mt-1 block text-text-2">{s.g[id].tag}</span>
                </span>
                <span className="ada-t-label mt-auto text-brand">
                  {off ? s.unavailable : l?.doneToday ? s.done : started ? s.resume : s.play}
                  {card && !off ? <span className="text-text-3"> · #{card.number}</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {today ? <Countdown nextAt={today.nextAt} label={s.next} /> : null}
    </div>
  );
}

function readJsonSafe(id: GameId): boolean {
  const v = readJson<{ date?: string; rows?: unknown[]; found?: unknown[]; answers?: unknown[] }>(
    `${id}.state`,
  );
  if (!v) return false;
  return !!(v.rows?.length || v.found?.length || v.answers?.some(Boolean));
}
