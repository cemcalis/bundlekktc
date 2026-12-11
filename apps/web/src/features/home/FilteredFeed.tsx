"use client";

import { uniqueById } from "@ada/shared";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { parseRegion } from "@/components/shell/RegionSwitcher";
import { StoryCard } from "@/components/story/StoryCard";
import { LoadMore } from "@/components/ui/LoadMore";
import { FeedSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { useStoriesInfinite } from "@/lib/api/hooks";
import type { FeedFilterValue } from "./FeedFilter";
import { LabelChip } from "./LabelChip";
import { labelFor } from "./labels";
import { useMostRead } from "./use-most-read";

/** Result list for an active filter (client fetch through the same API, cursor pagination). */
export default function FilteredFeed({ filter }: { filter: FeedFilterValue }) {
  const t = useTranslations("Engage");
  const locale = useLocale();
  const params = useSearchParams();
  const mostRead = useMostRead();
  const region = filter.region ?? parseRegion(params.get("region"));
  const q = useStoriesInfinite({
    region,
    sort: filter.sort,
    ...(filter.category ? { category: filter.category } : {}),
  });
  const items = uniqueById(q.data?.pages.flatMap((p) => p.items)); // dedupe: a story id renders once
  if (q.isLoading) return <FeedSkeleton count={4} />;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  if (items.length === 0) return <EmptyState title={t("filterEmpty")} text={t("filterEmptyText")} />;
  return (
    <div className="flex flex-col gap-6" aria-live="polite">
      <ul className="ada-stagger grid grid-cols-1 gap-4 md:grid-cols-2">
        {items.map((s) => {
          const k = labelFor(s, mostRead);
          return (
            <li key={s.shortId} className="flex">
              <StoryCard
                story={s}
                variant="standard"
                locale={locale}
                className="w-full"
                badge={k ? <LabelChip kind={k} locale={locale} /> : undefined}
              />
            </li>
          );
        })}
      </ul>
      <LoadMore
        loading={q.isFetchingNextPage}
        end={!q.hasNextPage}
        onLoadMore={q.hasNextPage ? () => void q.fetchNextPage() : undefined}
      />
    </div>
  );
}
