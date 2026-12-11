"use client";

import { uniqueById } from "@ada/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocale } from "next-intl";
import { StoryCard } from "@/components/story/StoryCard";
import { LoadMore } from "@/components/ui/LoadMore";
import { FeedSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { getBrowserApi } from "@/lib/api/client";
import { LabelChip } from "./LabelChip";
import { labelFor } from "./labels";
import { useHomeCopy } from "./use-copy";
import { useMostRead } from "./use-most-read";

/** Newest stories of one followed topic (client fetch, cursor pagination). */
export default function TopicFeed({ slug }: { slug: string }) {
  const c = useHomeCopy();
  const locale = useLocale();
  const mostRead = useMostRead();
  const q = useInfiniteQuery({
    queryKey: ["topic-stories", slug],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => getBrowserApi().topic(slug, { cursor: pageParam }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = uniqueById(q.data?.pages.flatMap((p) => p.items)); // dedupe: a story id renders once
  if (q.isLoading) return <FeedSkeleton count={4} />;
  if (q.isError) return <ErrorState onRetry={() => void q.refetch()} />;
  if (items.length === 0) return <EmptyState title={c.topicEmpty} />;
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
