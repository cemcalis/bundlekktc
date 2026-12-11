// biome-ignore-all lint/a11y/useSemanticElements: ARIA groups for the story progress and speed buttons (a fieldset would add default styling/legend semantics)
"use client";

import { Headphones, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { atRate, chapterAt, chapterFills, clock, elapsedMs, RATES } from "./machine";
import type { Briefing } from "./types";
import { useBriefingSpeech } from "./useBriefingSpeech";

/** All strings come from the server page (no client namespace needed). `{x}` placeholders are filled here. */
export interface BriefingLabels {
  aiLabel: string;
  player: string;
  play: string;
  pause: string;
  replay: string;
  prev: string;
  next: string;
  speed: string;
  voice: string;
  goTo: string;
  storyOf: string;
  intro: string;
  outro: string;
  time: string;
  progress: string;
  noSpeech: string;
  noVoice: string;
  stories: string;
  openStory: string;
  sourceNote: string;
  sourcesMore: string;
  nowReading: string;
  aiNote: string;
  count: string;
  edition: string;
}
const fill = (s: string, v: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ada-focus-ring)]";

export function BriefingView({
  briefing,
  locale,
  labels,
}: {
  briefing: Briefing;
  locale: string;
  labels: BriefingLabels;
}) {
  const track = briefing.script;
  const sp = useBriefingSpeech(track, track.lang);
  const { state, dispatch } = sp;
  const playing = state.status === "playing";
  const [, tick] = useState(0);
  const listRefs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [playing]);

  const chapter = chapterAt(track, state.index);
  const cur = track.sentences[state.index];
  const within =
    playing && cur ? Math.min(0.98, ((Date.now() - sp.sentenceAt.current) * state.rate) / cur.durationMs) : 0;
  const fills = chapterFills(track, state, within);
  const elapsed = clock(atRate(elapsedMs(track, state, within), state.rate));
  const total = clock(atRate(track.totalMs, state.rate));
  const item =
    chapter >= 0 ? briefing.items[chapter] : state.status === "idle" ? briefing.items[0] : undefined;
  const first = track.chapters[0]?.from ?? 0;
  const where =
    chapter >= 0
      ? fill(labels.storyOf, { current: chapter + 1, total: briefing.items.length })
      : state.status === "idle"
        ? labels.edition
        : state.index < first
          ? labels.intro
          : labels.outro;

  // Keep the story being read in view next to the sticky player (instant under reduced motion).
  useEffect(() => {
    // Only beside the sticky player (large screens): on a phone the list would scroll the controls away.
    if (!playing || chapter < 0 || !window.matchMedia("(min-width: 1024px)").matches) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    listRefs.current[chapter]?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [playing, chapter]);

  const btn = cn(
    "ada-press inline-flex size-12 items-center justify-center rounded-full text-text-1 hover:bg-bg-sunken",
    FOCUS,
  );

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section aria-labelledby="briefing-stories" className="flex flex-col gap-4">
        <h2 id="briefing-stories" className="ada-t-h3">
          {labels.stories}
        </h2>
        <ol className="flex flex-col gap-3">
          {briefing.items.map((it, i) => {
            const active = i === chapter && state.status !== "idle";
            return (
              <li
                key={it.shortId}
                ref={(el) => {
                  listRefs.current[i] = el;
                }}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "ada-card relative flex gap-4 rounded-lg p-4 md:p-5",
                  active && "outline-2 outline-brand",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "ada-t-label mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full tabular-nums",
                    active ? "bg-brand text-brand-contrast" : "bg-bg-sunken text-text-2",
                  )}
                >
                  {it.rank}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <h3 className="ada-t-card-title text-pretty">
                    <Link
                      href={it.path}
                      className={cn("rounded-sm after:absolute after:inset-0 after:content-['']", FOCUS)}
                      aria-label={`${labels.openStory}: ${it.headline}`}
                    >
                      {it.headline}
                    </Link>
                  </h3>
                  <p className="ada-t-body max-w-[68ch] text-text-2">{it.summary}</p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {it.sources.slice(0, 2).map((s) => (
                      <span
                        key={s.name}
                        className="ada-t-label-sm inline-flex max-w-[16rem] items-center gap-1.5 rounded-pill bg-bg-sunken py-0.5 ps-0.5 pe-2.5 text-text-2"
                      >
                        <span
                          aria-hidden
                          className="inline-flex size-5 items-center justify-center rounded-full bg-brand-soft text-[0.6875rem] text-brand-soft-text"
                        >
                          {s.name.trim().slice(0, 1).toLocaleUpperCase("tr-TR")}
                        </span>
                        <span className="truncate">{s.name}</span>
                      </span>
                    ))}
                    {it.sourceCount > 2 ? (
                      <span className="ada-t-caption text-text-3">
                        {fill(labels.sourcesMore, { count: it.sourceCount - 2 })}
                      </span>
                    ) : null}
                    <RelativeTime
                      iso={it.publishedAt}
                      locale={locale}
                      className="ada-t-caption text-text-3"
                    />
                    {it.summaryKind === "excerpt" ? (
                      <span className="ada-t-caption text-text-3">{labels.sourceNote}</span>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="ada-t-caption max-w-[68ch] text-text-3">{labels.aiNote}</p>
      </section>

      <aside
        aria-label={labels.player}
        className="order-first flex flex-col gap-4 self-start rounded-xl ada-card p-5 lg:sticky lg:top-28 lg:order-none"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="ada-t-label-sm inline-flex items-center gap-1.5 rounded-pill bg-accent-soft px-2.5 py-0.5 text-accent-text">
            <Headphones aria-hidden className="size-3.5" />
            {labels.aiLabel}
          </span>
          <span className="ada-t-caption text-text-2 tabular-nums">
            {fill(labels.time, { elapsed, total })}
          </span>
        </div>

        <div className="min-h-[3.25rem]">
          <p className="ada-t-label-sm text-accent-text">{where}</p>
          {item ? <p className="ada-t-label line-clamp-2 text-text-1">{item.headline}</p> : null}
        </div>
        <p className="sr-only" aria-live="polite">
          {item ? `${where}: ${item.headline}` : where}
        </p>

        <div role="group" aria-label={labels.progress} className="flex gap-1">
          {track.chapters.map((c, i) => (
            <button
              key={c.itemIndex}
              type="button"
              disabled={!sp.supported}
              aria-label={fill(labels.goTo, { n: i + 1 })}
              aria-current={i === chapter ? "true" : undefined}
              onClick={() => dispatch({ type: "seekChapter", chapter: i })}
              className={cn("group flex h-7 flex-1 items-center rounded-sm", FOCUS)}
            >
              <span className="relative block h-1.5 w-full overflow-hidden rounded-full bg-border-strong">
                <span
                  className="absolute inset-y-0 start-0 block w-full origin-left bg-brand rtl:origin-right"
                  style={{ transform: `scaleX(${fills[i] ?? 0})` }}
                />
              </span>
            </button>
          ))}
        </div>

        {sp.supported ? (
          <>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                className={btn}
                aria-label={labels.prev}
                onClick={() => dispatch({ type: "prevChapter" })}
              >
                <SkipBack aria-hidden className="size-6 rtl:-scale-x-100" />
              </button>
              <button
                type="button"
                aria-label={state.status === "ended" ? labels.replay : playing ? labels.pause : labels.play}
                onClick={() => dispatch({ type: "toggle" })}
                className={cn(
                  "ada-press inline-flex size-16 items-center justify-center rounded-full bg-brand text-brand-contrast hover:bg-brand-hover",
                  FOCUS,
                )}
              >
                {playing ? (
                  <Pause aria-hidden className="size-7" fill="currentColor" />
                ) : (
                  <Play aria-hidden className="size-7" fill="currentColor" />
                )}
              </button>
              <button
                type="button"
                className={btn}
                aria-label={labels.next}
                onClick={() => dispatch({ type: "nextChapter" })}
              >
                <SkipForward aria-hidden className="size-6 rtl:-scale-x-100" />
              </button>
            </div>

            <div
              role="group"
              aria-label={fill(labels.speed, { value: state.rate })}
              className="flex flex-wrap justify-center gap-1.5"
            >
              {RATES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={state.rate === r}
                  onClick={() => sp.setRate(r)}
                  className={cn(
                    "ada-t-label-sm min-h-11 min-w-12 rounded-pill border px-3 tabular-nums",
                    FOCUS,
                    state.rate === r
                      ? "border-brand bg-brand-soft text-brand-soft-text"
                      : "border-border bg-bg-sunken text-text-1 hover:border-border-strong",
                  )}
                >
                  {`${r}x`}
                </button>
              ))}
            </div>

            {sp.voices.length > 1 ? (
              <label className="ada-t-label-sm flex items-center justify-between gap-3 text-text-2 in-data-[easy=1]:hidden">
                {labels.voice}
                <select
                  value={sp.voiceUri}
                  onChange={(e) => sp.setVoice(e.target.value)}
                  className={cn(
                    "ada-t-body-sm min-h-11 max-w-[14rem] rounded-md border border-border bg-bg-sunken px-3 text-text-1",
                    FOCUS,
                  )}
                >
                  {sp.voices.map((v) => (
                    <option key={v.uri} value={v.uri}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            {sp.noVoice ? <p className="ada-t-caption text-text-2">{labels.noVoice}</p> : null}
          </>
        ) : (
          <p className="ada-t-body-sm text-text-2">{labels.noSpeech}</p>
        )}
      </aside>
    </div>
  );
}
