"use client";

import type { StoryCard } from "@ada/shared";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { getBrowserApi } from "@/lib/api/client";
import { useHomeCopy } from "../home/use-copy";
import {
  arrowDir,
  collectList,
  indexIn,
  neighbours,
  parse,
  positionText,
  READ_DIR_KEY,
  READ_LIST_KEY,
  type ReadItem,
  swipeDir,
} from "./reading-list";

/** Things that scroll or type sideways on their own: a swipe that starts there must not change the story. */
const OWN_GESTURE =
  'input, textarea, select, [contenteditable="true"], [role="tablist"], [data-no-swipe], .ada-no-scrollbar, table, pre';

/**
 * Previous / next story for the list the reader came from (or the latest stories on a direct visit). Buttons, arrow
 * keys and swipe all do the same thing: `router.replace` to the neighbour's own URL, so every story keeps its
 * own indexable, shareable address and Back still returns to the list in one step. Transform/opacity only.
 */
export function StoryNav({ path }: { path: string }) {
  const c = useHomeCopy();
  const locale = useLocale();
  const router = useRouter();
  const [list, setList] = useState<ReadItem[] | null>(null);

  // The saved list wins; a direct visit (search, share link) falls back to the latest stories, fetched after idle.
  useEffect(() => {
    let alive = true;
    let saved: ReadItem[] = [];
    try {
      saved = parse(sessionStorage.getItem(READ_LIST_KEY), Date.now());
    } catch {
      /* ignore */
    }
    if (indexIn(saved, path) >= 0) {
      setList(saved);
      return;
    }
    const run = () =>
      getBrowserApi()
        .latest({})
        .then((r) => {
          if (!alive) return;
          const items = collectList(
            r.items.map((s: StoryCard) => ({ path: s.path, title: s.headline.text })),
          );
          setList(items);
        })
        .catch(() => alive && setList([]));
    const id = window.requestIdleCallback
      ? window.requestIdleCallback(run, { timeout: 3000 })
      : window.setTimeout(run, 1200);
    return () => {
      alive = false;
      if (window.cancelIdleCallback) window.cancelIdleCallback(id);
      else window.clearTimeout(id);
    };
  }, [path]);

  const index = list ? indexIn(list, path) : -1;
  // A direct visit (search, share link: the story is not in the list) offers the newest story as "next", by button only.
  const direct = list !== null && index < 0;
  const { prev, next } = useMemo(
    () =>
      list && index >= 0
        ? neighbours(list, index)
        : { prev: null, next: direct && list?.[0] ? list[0] : null },
    [list, index, direct],
  );
  const go = useCallback(
    (dir: "prev" | "next") => {
      const to = dir === "prev" ? prev : next;
      if (!to) return;
      try {
        sessionStorage.setItem(READ_DIR_KEY, dir);
      } catch {
        /* ignore */
      }
      router.replace(to.path);
    },
    [prev, next, router],
  );

  // Warm the neighbours so the swap is instant.
  useEffect(() => {
    if (prev) router.prefetch(prev.path);
    if (next) router.prefetch(next.path);
  }, [prev, next, router]);

  // Arrow keys and swipe.
  useEffect(() => {
    if ((!prev && !next) || direct) return;
    const rtl = document.documentElement.dir === "rtl";
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.("input, textarea, select, [contenteditable='true'], [role='dialog']")) return;
      const dir = arrowDir(e.key, rtl);
      if (dir) go(dir);
    };
    let sx = 0;
    let sy = 0;
    let blocked = false;
    const onStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t || e.touches.length > 1) {
        blocked = true;
        return;
      }
      sx = t.clientX;
      sy = t.clientY;
      blocked =
        Boolean((e.target as Element | null)?.closest?.(OWN_GESTURE)) || !!window.getSelection()?.toString();
    };
    const onEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (!t) return;
      const dir = swipeDir(t.clientX - sx, t.clientY - sy, rtl, blocked);
      if (dir) go(dir);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchend", onEnd);
    };
  }, [prev, next, go, direct]);

  // Entry motion after a swap (opacity + a short slide; none for reduced motion).
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per story (path changes on every swap)
  useEffect(() => {
    let dir: string | null = null;
    try {
      dir = sessionStorage.getItem(READ_DIR_KEY);
      sessionStorage.removeItem(READ_DIR_KEY);
    } catch {
      /* ignore */
    }
    if (!dir || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rtl = document.documentElement.dir === "rtl";
    const from = (dir === "next") !== rtl ? 28 : -28;
    document.querySelector("article")?.animate(
      [
        { opacity: 0, transform: `translateX(${from}px)` },
        { opacity: 1, transform: "none" },
      ],
      { duration: 240, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    );
  }, [path]);

  // The bar's slot is always there (server HTML included): its height never depends on what the list turns out to
  // contain, so nothing below it can move when the list arrives (CLS 0).
  if (!list) return <div aria-hidden className="min-h-11 w-full max-w-[720px]" />;
  const pos = index >= 0 ? positionText(index, list.length) : "";
  const btn =
    "ada-press inline-flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-pill border border-border-strong px-3 text-text-1 no-underline disabled:opacity-40";
  return (
    <nav
      aria-label={c.navLabel}
      className="flex w-full max-w-[720px] items-center justify-between gap-2"
      data-no-swipe=""
    >
      {!prev ? (
        <Link href="/" className={btn}>
          <ChevronLeft aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" />
          <span className="ada-t-label truncate">{c.latestStories}</span>
        </Link>
      ) : (
        <button
          type="button"
          onClick={() => go("prev")}
          className={btn}
          aria-label={`${c.prev}: ${prev.title}`}
          lang={locale}
        >
          <ChevronLeft aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" />
          <span className="ada-t-label truncate max-sm:sr-only">{c.prev}</span>
        </button>
      )}
      <span className="ada-t-label-sm shrink-0 tabular-nums text-text-3" aria-live="polite">
        {pos}
      </span>
      <button
        type="button"
        disabled={!next}
        onClick={() => go("next")}
        className={btn}
        aria-label={next ? `${c.next}: ${next.title}` : c.next}
        lang={locale}
      >
        <span className="ada-t-label truncate max-sm:sr-only">{c.next}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 rtl:-scale-x-100" />
      </button>
    </nav>
  );
}
