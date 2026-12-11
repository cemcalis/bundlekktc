"use client";

import type { StoryCard as StoryCardData } from "@ada/shared";
import { Bookmark, Check, ChevronRight } from "lucide-react";
import { useLocale } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { StoryCard } from "@/components/story/StoryCard";
import { useProfile } from "@/features/profile/ProfileProvider";
import { fill, getEasyCopy } from "@/features/settings/easy-copy";
import { Link } from "@/i18n/navigation";
import { deviceApi } from "@/lib/device";
import { briefProgress, continueList, forYouPicks, READ_LOG_KEY, type ReadEntry } from "./brief-math";

export interface BriefItem {
  path: string;
  title: string;
}

function readLog(): ReadEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(READ_LOG_KEY) ?? "[]");
    return Array.isArray(v) ? (v as ReadEntry[]) : [];
  } catch {
    return [];
  }
}

/**
 * Returning-reader shelves on the home page: "Bugün" (calm progress, no streaks), "Okumaya devam et",
 * a read-later reminder and "Seni ilgilendirebilir". Renders NOTHING for a first visit (so it can never shift
 * the layout for new readers or for the Lighthouse run) and only ever uses data stored on this browser.
 */
export default function HomeShelves({ brief }: { brief: BriefItem[] }) {
  const locale = useLocale();
  const c = getEasyCopy(locale);
  const p = useProfile();
  const [log, setLog] = useState<ReadEntry[] | null>(null);
  const [forYou, setForYou] = useState<StoryCardData[]>([]);
  useEffect(() => setLog(readLog()), []);

  const hasFollows = p.ready && p.hasDevice && (p.profile?.follows.length ?? 0) > 0;
  useEffect(() => {
    if (!hasFollows) return;
    let alive = true;
    deviceApi()
      .forYou({ limit: 8 })
      .then((page) => alive && setForYou(page.items))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [hasFollows]);

  const progress = useMemo(
    () =>
      briefProgress(
        brief.map((b) => ({ shortId: b.path })),
        (log ?? []).map((l) => ({ shortId: l.path, at: l.at })),
      ),
    [brief, log],
  );
  const cont = useMemo(
    () => continueList((log ?? []).map((l) => ({ ...l, shortId: l.path, subject: "story" }))),
    [log],
  );
  const picks = useMemo(
    () =>
      forYouPicks(
        forYou.map((s) => ({ ...s, shortId: s.path })),
        brief.map((b) => ({ shortId: b.path })),
      ),
    [forYou, brief],
  );
  const saved = p.bookmarks.length;
  if (!log || (log.length === 0 && picks.length === 0)) return null;

  const next = brief.find((b) => b.path === progress.nextId);
  const done = progress.remaining === 0;
  return (
    <div className="flex flex-col gap-5" data-testid="home-shelves">
      {brief.length >= 3 ? (
        <section aria-labelledby="shelf-today" className="rounded-lg bg-brand-soft p-4 text-brand-soft-text">
          <div className="flex items-center gap-3">
            <Check aria-hidden className={`size-6 shrink-0 ${done ? "" : "opacity-0"}`} />
            <div className="min-w-0 flex-1">
              <h2 id="shelf-today" className="ada-t-label">
                {c.today}
              </h2>
              <p className="ada-t-body" aria-live="polite">
                {done ? c.todayDone : fill(c.todayLeft, progress.remaining)}
              </p>
            </div>
            {!done && next ? (
              <Link
                href={next.path}
                className="ada-press inline-flex min-h-11 shrink-0 items-center gap-1 rounded-pill border-2 border-brand px-4 font-semibold"
              >
                {c.todayOpen}
                <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
              </Link>
            ) : null}
          </div>
          <div aria-hidden className="mt-3 flex h-1.5 overflow-hidden rounded-pill bg-surface">
            <span className="bg-brand" style={{ flexGrow: progress.ratio }} />
            <span style={{ flexGrow: 1 - progress.ratio }} />
          </div>
        </section>
      ) : null}

      {cont.length > 0 ? (
        <section aria-labelledby="shelf-continue" className="flex flex-col gap-2">
          <h2 id="shelf-continue" className="ada-t-h3">
            {c.continueTitle}
          </h2>
          <p className="ada-t-caption text-text-3">{c.continueSub}</p>
          <ul className="flex flex-col gap-2">
            {cont.map((e) => (
              <li key={e.path}>
                <Link
                  href={e.path}
                  className="ada-press flex min-h-11 items-center gap-3 rounded-lg ada-card px-3 py-2"
                >
                  <span className="ada-t-body-sm min-w-0 flex-1 line-clamp-2">{e.title}</span>
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-text-3 rtl:-scale-x-100" />
                </Link>
              </li>
            ))}
          </ul>
          {saved > 0 ? (
            <Link
              href="/kaydedilenler"
              className="ada-t-label inline-flex min-h-11 items-center gap-2 text-brand-soft-text underline underline-offset-4"
            >
              <Bookmark aria-hidden className="size-4" />
              {fill(c.remind, saved)}
            </Link>
          ) : null}
        </section>
      ) : null}

      {picks.length > 0 ? (
        <section aria-labelledby="shelf-foryou" className="flex flex-col gap-2">
          <h2 id="shelf-foryou" className="ada-t-h3">
            {c.forYou}
          </h2>
          <p className="ada-t-caption text-text-3">{c.forYouSub}</p>
          <ul className="flex flex-col gap-3">
            {picks.slice(0, 3).map((s) => (
              <li key={s.shortId} className="flex">
                <StoryCard story={s} variant="compact" locale={locale} className="w-full" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
