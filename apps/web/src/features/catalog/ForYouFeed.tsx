"use client";

import type { StoryCard as StoryCardData } from "@ada/shared";
import { Sparkles } from "lucide-react";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { StoryCard } from "@/components/story/StoryCard";
import { buttonClasses } from "@/components/ui/Button";
import { LoadMore } from "@/components/ui/LoadMore";
import { FeedSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Link } from "@/i18n/navigation";
import { deviceApi } from "@/lib/device";
import { useProfile } from "../profile/ProfileProvider";
import { useCopy } from "./useCopy";

/**
 * "Sana özel": the personalised ranking from /v1/feed/for-you. Without a device (nothing followed yet) it shows the
 * interest-chip invitation instead of an empty list. Each card carries its true reason ("neden bu haber").
 */
export function ForYouFeed() {
  const c = useCopy();
  const locale = useLocale();
  const p = useProfile();
  const [items, setItems] = useState<StoryCardData[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error" | "done">("idle");
  const started = useRef(false);

  const load = useCallback(async (cursor?: string) => {
    setState("loading");
    try {
      const page = await deviceApi().forYou({ limit: 12, ...(cursor ? { cursor } : {}) });
      setItems((cur) => (cursor ? [...cur, ...page.items] : page.items));
      setNext(page.nextCursor);
      setState("done");
    } catch {
      setState("error");
    }
  }, []);

  useEffect(() => {
    if (!p.ready || !p.hasDevice || started.current) return;
    started.current = true;
    void load();
  }, [p.ready, p.hasDevice, load]);

  if (!p.ready) return <FeedSkeleton count={4} />;
  if (!p.hasDevice || (p.profile?.follows.length ?? 0) === 0)
    return (
      <EmptyState
        compact
        title={c.fyIntroTitle}
        text={c.fyIntroText}
        action={
          <Link href="/ilgi-alanlari" className={buttonClasses({})}>
            {c.myPickInterests}
          </Link>
        }
      />
    );
  if (state === "error") return <ErrorState compact title={c.loadFailed} onRetry={() => void load()} />;
  if (state !== "done" && items.length === 0) return <FeedSkeleton count={4} />;
  if (items.length === 0) return <EmptyState compact title={c.fyEmptyTitle} text={c.fyEmptyText} />;

  return (
    <div className="flex flex-col gap-4">
      <ul className="ada-stagger grid grid-cols-1 gap-4 md:grid-cols-2">
        {items.map((s) => (
          <li key={s.shortId} className="flex flex-col gap-1.5">
            <StoryCard story={s} variant="standard" locale={locale} />
            {s.reason ? (
              <p className="ada-t-body-sm flex items-center gap-1.5 px-1 text-text-3" title={c.fyWhy}>
                <Sparkles aria-hidden className="size-3.5 shrink-0 text-brand" />
                <span className="sr-only">{c.fyWhy} </span>
                {s.reason.label}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <LoadMore
        end={!next}
        loading={state === "loading"}
        onLoadMore={next ? () => void load(next) : undefined}
        nextHref={undefined}
      />
    </div>
  );
}
