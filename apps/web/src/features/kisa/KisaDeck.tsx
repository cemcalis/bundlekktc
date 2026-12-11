// biome-ignore-all lint/a11y/useSemanticElements: the WAI-ARIA carousel pattern requires role=group slides inside a region

"use client";

import type { StoryCard as StoryCardData, StoryDetail, StoryListing } from "@ada/shared";
import { useQueries } from "@tanstack/react-query";
import { ArrowUpRight, BookOpen, ChevronDown, ChevronUp, Layers, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Headline } from "@/components/story/Headline";
import { Kicker } from "@/components/story/Kicker";
import { AiLabel } from "@/components/ui/AiLabel";
import { ButtonLink, IconButton } from "@/components/ui/Button";
import { ImageWithFallback } from "@/components/ui/ImageWithFallback";
import { RelativeTime } from "@/components/ui/RelativeTime";
import { SourceBadge } from "@/components/ui/SourceBadge";
import { useRouter } from "@/i18n/navigation";
import { getBrowserApi } from "@/lib/api/client";
import { useStoriesInfinite } from "@/lib/api/hooks";
import { cn } from "@/lib/cn";
import { usePrefersReducedMotion } from "@/lib/motion/reduced";
import { absoluteUrl } from "@/lib/seo/site";
import { HeadlineMark } from "../clickbait/HeadlineMark";
import { ReportHeadline } from "../clickbait/ReportHeadline";
import { ShareButton } from "../common/ShareButton";
import { SaveButton } from "../profile/SaveButton";
import { PushOptIn } from "../push/PushOptIn";
import { noteValue } from "../push/webpush";
import { clampWords } from "./summary";

type Slide = { kind: "story"; story: StoryCardData } | { kind: "push" } | { kind: "end" };

/** After this many cards the push opt-in appears once (value first, then the ask). */
const PUSH_AFTER = 5;
const PRELOAD_AHEAD = 2;
const SWIPE_PX = 56;
const FEED_SCOPE = { limit: 30 } as const;

/**
 * Kısa: full-screen, swipeable story cards with 60-word summaries.
 * Keyboard (arrows, J/K, space, Home/End, Esc), touch/pen swipe, wheel, visible prev/next buttons,
 * neighbour preloading (details + images) and an instant fallback under reduced motion.
 */
export function KisaDeck({ initial, locale }: { initial: StoryListing; locale: string }) {
  const t = useTranslations("Parity.kisa");
  const router = useRouter();
  const reduce = usePrefersReducedMotion();
  const feed = useStoriesInfinite(FEED_SCOPE, initial);
  const stories = useMemo(
    () => feed.data?.pages.flatMap((p) => p.items) ?? initial.items,
    [feed.data, initial],
  );

  const slides = useMemo<Slide[]>(() => {
    const out: Slide[] = stories.map((story) => ({ kind: "story", story }));
    if (out.length > PUSH_AFTER) out.splice(PUSH_AFTER, 0, { kind: "push" });
    if (!feed.hasNextPage) out.push({ kind: "end" });
    return out;
  }, [stories, feed.hasNextPage]);

  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState(0);
  const [height, setHeight] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; id: number } | null>(null);
  const wheelLock = useRef(0);
  const last = slides.length - 1;

  const go = useCallback((to: number) => setIndex(Math.min(Math.max(to, 0), Math.max(last, 0))), [last]);
  const step = useCallback(
    (d: number) => setIndex((i) => Math.min(Math.max(i + d, 0), Math.max(last, 0))),
    [last],
  );

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const measure = () => setHeight(root.current?.clientHeight ?? 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // lock page scroll behind the deck
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // more stories when close to the end
  useEffect(() => {
    if (index >= slides.length - 4 && feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
  }, [index, slides.length, feed]);

  // one meaningful read per story card reached
  const current = slides[index];
  const currentId = current?.kind === "story" ? current.story.shortId : null;
  useEffect(() => {
    if (currentId) noteValue();
  }, [currentId]);

  // preload details for the current card and the next ones (summary text + offline cache via the service worker)
  const preloadIds = useMemo(() => {
    const ids: string[] = [];
    for (let i = Math.max(index - 1, 0); i <= index + PRELOAD_AHEAD && i < slides.length; i++) {
      const s = slides[i];
      if (s?.kind === "story") ids.push(s.story.shortId);
    }
    return ids;
  }, [index, slides]);
  const details = useQueries({
    queries: preloadIds.map((id) => ({
      queryKey: ["story-detail", id],
      queryFn: ({ signal }: { signal: AbortSignal }) => getBrowserApi().story(id, { signal }),
      staleTime: 300_000,
      retry: 1,
    })),
  });
  const detailById = useMemo(() => {
    const m = new Map<string, StoryDetail>();
    preloadIds.forEach((id, i) => {
      const d = details[i]?.data;
      if (d) m.set(id, d);
    });
    return m;
  }, [preloadIds, details]);

  const onKey = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el.closest("input, textarea, select, [role=dialog]")) return;
    const interactive = el.closest("a, button");
    switch (e.key) {
      case "ArrowDown":
      case "PageDown":
      case "j":
      case "J":
        e.preventDefault();
        step(1);
        break;
      case "ArrowUp":
      case "PageUp":
      case "k":
      case "K":
        e.preventDefault();
        step(-1);
        break;
      case " ":
        if (interactive) return;
        e.preventDefault();
        step(e.shiftKey ? -1 : 1);
        break;
      case "Home":
        e.preventDefault();
        go(0);
        break;
      case "End":
        e.preventDefault();
        go(last);
        break;
      case "Escape":
        router.push("/");
        break;
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("a, button, input, textarea, select, [role=dialog]")) return;
    start.current = { y: e.clientY, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!start.current || start.current.id !== e.pointerId || reduce) return;
    const dy = e.clientY - start.current.y;
    // rubber-band at the ends
    const atEdge = (dy > 0 && index === 0) || (dy < 0 && index === last);
    setDrag(atEdge ? dy / 4 : dy);
  };
  const onPointerEnd = (e: PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s || s.id !== e.pointerId) return;
    const dy = e.clientY - s.y;
    setDrag(0);
    if (dy <= -SWIPE_PX) step(1);
    else if (dy >= SWIPE_PX) step(-1);
  };
  const onWheel = (e: React.WheelEvent) => {
    if (Math.abs(e.deltaY) < 30) return;
    const now = Date.now();
    if (now - wheelLock.current < 500) return;
    wheelLock.current = now;
    step(e.deltaY > 0 ? 1 : -1);
  };

  if (stories.length === 0) {
    return (
      <div className="fixed inset-0 z-[var(--ada-z-tab-bar)] grid place-items-center bg-bg p-6 text-center">
        <div className="flex flex-col items-center gap-4">
          <p className="ada-t-body text-text-2">{t("empty")}</p>
          <ButtonLink href="/" variant="secondary">
            {t("close")}
          </ButtonLink>
        </div>
      </div>
    );
  }

  const pct = ((Math.min(index, last) + 1) / slides.length) * 100;
  const offset = -index * height + drag;

  return (
    <div
      ref={root}
      role="region"
      aria-roledescription="carousel"
      aria-label={t("region")}
      tabIndex={-1}
      data-testid="kisa"
      onKeyDown={onKey}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      className="fixed inset-0 z-[var(--ada-z-tab-bar)] touch-none overflow-hidden bg-bg text-text-1 outline-none select-none"
    >
      {/* progress + chrome */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10">
        <div className="h-1 w-full bg-[color-mix(in_srgb,var(--ada-text-1)_10%,transparent)]">
          <div
            className="h-full origin-[0_50%] bg-brand transition-transform duration-[var(--ada-spring-soft-dur)] ease-[var(--ada-spring-soft)] rtl:origin-[100%_50%]"
            style={{ transform: `scaleX(${pct / 100})` }}
            data-testid="kisa-progress"
          />
        </div>
        <div className="pointer-events-auto flex items-center justify-between gap-2 px-2 pt-2 md:px-4">
          <span
            className="ada-glass ada-glass-thin ada-glass-flat ada-t-label-sm rounded-pill px-3 py-1 tabular-nums text-text-1"
            aria-live="polite"
            data-testid="kisa-position"
          >
            {t("position", { n: String(Math.min(index + 1, slides.length)), total: String(slides.length) })}
          </span>
          <IconButton label={t("close")} tone="raised" onClick={() => router.push("/")}>
            <X aria-hidden className="size-5" />
          </IconButton>
        </div>
      </div>

      <div
        className={cn(
          "h-full",
          reduce
            ? ""
            : "transition-transform duration-[var(--ada-spring-soft-dur)] ease-[var(--ada-spring-soft)]",
        )}
        style={{
          transform: `translate3d(0, ${offset}px, 0)`,
          transitionDuration: reduce || start.current ? "0ms" : undefined,
          height: height || "100%",
        }}
      >
        {slides.map((s, i) => {
          const near = Math.abs(i - index) <= PRELOAD_AHEAD;
          return (
            <div
              key={s.kind === "story" ? s.story.shortId : s.kind}
              role="group"
              aria-roledescription="slide"
              aria-label={t("position", { n: String(i + 1), total: String(slides.length) })}
              aria-hidden={i !== index}
              inert={i !== index}
              className="relative w-full overflow-hidden"
              style={{ height: height || "100%" }}
            >
              {near ? (
                s.kind === "story" ? (
                  <KisaSlide
                    story={s.story}
                    detail={detailById.get(s.story.shortId)}
                    locale={locale}
                    active={i === index}
                    priority={Math.abs(i - index) <= 1}
                  />
                ) : s.kind === "push" ? (
                  <div className="mx-auto grid h-full w-full max-w-[560px] place-items-center px-4">
                    <PushOptIn variant="card" />
                    <EndHint />
                  </div>
                ) : (
                  <div className="grid h-full place-items-center px-6 text-center">
                    <p className="ada-t-body text-text-2">{t("end")}</p>
                  </div>
                )
              ) : null}
            </div>
          );
        })}
      </div>

      {/* visible, focusable controls (also the reduced-motion and keyboard-less path) */}
      <div className="absolute end-2 top-1/2 z-10 flex -translate-y-1/2 flex-col gap-2 md:end-6">
        <IconButton label={t("prev")} tone="raised" disabled={index <= 0} onClick={() => step(-1)}>
          <ChevronUp aria-hidden className="size-5" />
        </IconButton>
        <IconButton label={t("next")} tone="raised" disabled={index >= last} onClick={() => step(1)}>
          <ChevronDown aria-hidden className="size-5" />
        </IconButton>
      </div>
      {index === 0 ? (
        <p className="ada-t-caption pointer-events-none absolute inset-x-0 bottom-2 z-10 text-center text-text-3">
          {t("hint")}
        </p>
      ) : null}
      {feed.isFetchingNextPage ? (
        <p className="sr-only" role="status">
          {t("loadingMore")}
        </p>
      ) : null}
    </div>
  );
}

function EndHint() {
  return null;
}

function KisaSlide({
  story,
  detail,
  locale,
  active,
  priority,
}: {
  story: StoryCardData;
  detail: StoryDetail | undefined;
  locale: string;
  active: boolean;
  priority: boolean;
}) {
  const t = useTranslations("Parity.kisa");
  const st = useTranslations("story");
  const aiSummary = detail?.summary.state === "ok" && detail.summary.text ? detail.summary : null;
  const raw = aiSummary?.text ?? detail?.teaser ?? story.teaser;
  const text = clampWords(raw);
  const first = story.sources[0];
  const hl = detail?.headline ?? story.headline;

  return (
    <article className="mx-auto flex h-full w-full max-w-[640px] flex-col md:max-w-[960px] md:flex-row md:items-center md:gap-8 md:px-8">
      <div className="relative h-[40%] min-h-[170px] w-full shrink-0 md:h-[70%] md:w-1/2 md:overflow-hidden md:rounded-xl">
        <ImageWithFallback
          fill
          image={story.image}
          category={story.category}
          priority={priority}
          alt={story.image?.alt ?? hl.text}
          sizes="(min-width: 768px) 480px, 100vw"
          rounded={false}
        />
      </div>
      <div
        style={
          {
            "--glass-accent": story.image?.dominantColor ?? `var(--ada-cat-${story.category})`,
          } as React.CSSProperties
        }
        className="ada-glass ada-glass-thick relative z-[1] -mt-6 flex min-h-0 flex-1 flex-col gap-3 overflow-hidden rounded-t-xl ps-5 pe-14 pt-5 pb-16 md:mt-0 md:justify-center md:rounded-xl md:p-8 md:pe-16"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Kicker category={story.category} locale={locale} />
          {story.flags.breaking ? (
            <span className="ada-caps ada-t-overline rounded-pill bg-breaking px-2.5 py-1 text-on-breaking">
              {st("breaking")}
            </span>
          ) : null}
        </div>
        <Headline
          headline={hl}
          as="h2"
          className="ada-t-h2 text-balance md:text-[length:var(--ada-type-h1-size)]"
        />
        <div className="flex flex-wrap items-center gap-2">
          <HeadlineMark headline={hl} />
          {active ? (
            <ReportHeadline
              shortId={story.shortId}
              aiHeadline={hl.isAi}
              tone="chip"
              className="min-h-11 py-0.5"
            />
          ) : null}
        </div>
        <p className="ada-t-body-lg text-text-1" data-testid="kisa-summary">
          {text}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-text-2">
          {aiSummary ? <AiLabel label={aiSummary.label} compact /> : null}
          {first ? <SourceBadge source={first} /> : null}
          <span aria-hidden>·</span>
          <RelativeTime iso={story.updatedAt} locale={locale} className="ada-t-caption tabular-nums" />
          {story.sourceCount > 1 ? (
            <span className="ada-t-label-sm inline-flex items-center gap-1 rounded-pill bg-bg-sunken px-2 py-0.5">
              <Layers aria-hidden className="size-3" />
              {t("sources", { count: story.sourceCount })}
            </span>
          ) : null}
          {!detail ? <span className="sr-only">{t("summaryPending")}</span> : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <ButtonLink href={story.path} size="md" iconEnd={<ArrowUpRight aria-hidden className="size-4" />}>
            {t("openStory")}
          </ButtonLink>
          <ButtonLink
            href={`/okuyucu/${story.slug}-${story.shortId}`}
            variant="secondary"
            icon={<BookOpen aria-hidden className="size-4" />}
          >
            {t("reader")}
          </ButtonLink>
          <SaveButton subject="story" shortId={story.shortId} tone="raised" surface="kisa" />
          <ShareButton
            url={absoluteUrl(story.path, locale)}
            title={hl.text}
            source={first?.name ?? ""}
            shortId={story.shortId}
          />
        </div>
      </div>
    </article>
  );
}
