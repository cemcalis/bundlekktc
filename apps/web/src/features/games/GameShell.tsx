"use client";

import type { GameStats } from "@ada/shared";
import { ArrowLeft, BarChart3, CircleHelp, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { Dialog, DialogContent } from "@/components/ui/Overlay";
import { Link } from "@/i18n/navigation";
import "./games.css";
import type { GamesStrings } from "./i18n";

/** Chrome shared by the three games: back link, title, how-to + stats sheets. */
export function GameShell({
  s,
  title,
  subtitle,
  help,
  stats,
  statsLabels,
  statsOpen,
  onStatsOpen,
  children,
}: {
  s: GamesStrings;
  title: string;
  subtitle: string;
  help: React.ReactNode;
  stats: GameStats;
  statsLabels?: string[];
  statsOpen: boolean;
  onStatsOpen: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div className="ada-container mx-auto max-w-[560px] pt-4 pb-10">
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/oyunlar"
          className="ada-press inline-flex min-h-11 items-center gap-1.5 rounded-pill pe-3 text-sm font-semibold text-text-2 hover:text-text-1"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
          {s.back}
        </Link>
        <div className="flex items-center gap-1">
          <IconButton label={s.help} onClick={() => setHelpOpen(true)}>
            <CircleHelp className="size-5" />
          </IconButton>
          <IconButton label={s.stats} onClick={() => onStatsOpen(true)}>
            <BarChart3 className="size-5" />
          </IconButton>
        </div>
      </div>
      <header className="mt-2 mb-5 text-center">
        <h1 className="ada-t-h1">{title}</h1>
        <p className="ada-t-body-sm mt-1 text-text-2">{subtitle}</p>
      </header>
      {children}
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent modal title={s.help}>
          <div className="ada-t-body flex flex-col gap-3 p-5 text-text-2">{help}</div>
        </DialogContent>
      </Dialog>
      <Dialog open={statsOpen} onOpenChange={onStatsOpen}>
        <DialogContent modal title={s.stats}>
          <StatsPanel s={s} stats={stats} labels={statsLabels} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function StatsPanel({ s, stats, labels }: { s: GamesStrings; stats: GameStats; labels?: string[] }) {
  const max = Math.max(1, ...stats.dist);
  const rate = stats.played ? Math.round((stats.won / stats.played) * 100) : 0;
  const cells: [string, number][] = [
    [s.played, stats.played],
    [s.winRate, rate],
    [s.streak, stats.streak],
    [s.maxStreak, stats.maxStreak],
  ];
  return (
    <div className="flex flex-col gap-5 p-5">
      <dl className="grid grid-cols-4 gap-2 text-center">
        {cells.map(([k, v]) => (
          <div key={k}>
            <dd className="ada-t-h2 tabular-nums">{v}</dd>
            <dt className="ada-t-body-sm text-text-3">{k}</dt>
          </div>
        ))}
      </dl>
      <div>
        <h3 className="ada-t-label mb-2 text-text-2">{s.distribution}</h3>
        <ul className="flex flex-col gap-1.5">
          {stats.dist.map((n, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed-size histogram
            <li key={i} className="flex items-center gap-2 text-sm">
              <span className="w-5 text-center tabular-nums text-text-2">{labels?.[i] ?? i + 1}</span>
              <span
                className="h-6 min-w-6 rounded-sm bg-brand px-2 text-end text-xs leading-6 font-bold text-brand-contrast tabular-nums"
                style={{ width: `${Math.max(8, (n / max) * 100)}%`, opacity: n === 0 ? 0.35 : 1 }}
              >
                {n}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Next-puzzle countdown to KKTC midnight (`nextAt` comes from the API so every device agrees). */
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
    <p className="ada-t-body-sm text-center text-text-2">
      {label} <span className="font-bold tabular-nums text-text-1">{t}</span>
    </p>
  );
}

export function ShareResult({ text, s }: { text: string; s: GamesStrings }) {
  const [msg, setMsg] = useState<string | null>(null);
  const run = async () => {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setMsg(s.copied);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(text);
        setMsg(s.copied);
      } catch {
        setMsg(s.shareFailed);
      }
    }
    setTimeout(() => setMsg(null), 2200);
  };
  return (
    <div className="flex flex-col items-center gap-1">
      <Button onClick={run} icon={<Share2 className="size-4" />}>
        {s.share}
      </Button>
      <span role="status" className="ada-t-body-sm min-h-5 text-text-2">
        {msg}
      </span>
    </div>
  );
}

export function LoadError({ s, onRetry }: { s: GamesStrings; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-12 text-center">
      <p className="ada-t-body text-text-2">{s.loadError}</p>
      <Button variant="secondary" onClick={onRetry}>
        {s.retry}
      </Button>
    </div>
  );
}
