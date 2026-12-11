import { FeedSkeleton, StoryCardSkeleton } from "@/components/ui/Skeleton";

/** Route-level loading UI: same box model as the feed (no layout shift when content arrives). */
export default function Loading() {
  return (
    <div className="ada-container py-6">
      <div className="mb-6">
        <StoryCardSkeleton variant="hero" />
      </div>
      <FeedSkeleton />
    </div>
  );
}
