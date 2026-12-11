import type { StoryCard as StoryCardData } from "@ada/shared";
import { Fragment, type ReactNode } from "react";
import { StoryCard } from "@/components/story/StoryCard";
import { GrowthSlot } from "@/features/growth/GrowthSlot";
import { cn } from "@/lib/cn";

/** Responsive grid of standard story cards (1 / 2 / 3 columns). `priorityFirst` marks the LCP image. */
export function StoryGrid({
  stories,
  locale,
  columns = 3,
  priorityFirst = false,
  badgeFor,
  growth = false,
  className,
}: {
  stories: StoryCardData[];
  locale: string;
  columns?: 2 | 3;
  priorityFirst?: boolean;
  /** Optional honest label chip per card (see features/home/labels). */
  badgeFor?: (story: StoryCardData) => ReactNode;
  /** Allow one gentle growth invitation (widget / install / account) after the sixth story. */
  growth?: boolean;
  className?: string;
}) {
  return (
    <ul
      className={cn(
        "grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5",
        columns === 3 && "lg:grid-cols-3",
        className,
      )}
    >
      {stories.map((s, i) => (
        <Fragment key={s.shortId}>
          <li className="flex">
            <StoryCard
              story={s}
              locale={locale}
              priority={priorityFirst && i === 0}
              badge={badgeFor?.(s)}
              className="w-full"
            />
          </li>
          {growth && i === 5 ? <GrowthSlot kind="inline" /> : null}
        </Fragment>
      ))}
    </ul>
  );
}
