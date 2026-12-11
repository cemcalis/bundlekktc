// biome-ignore-all lint/suspicious/noArrayIndexKey: static, never-reordered lists (skeletons, decorative art, key points)
import { cn } from "@/lib/cn";

/** Base shimmer block. Reduced motion: static (handled by `.ada-skeleton` in tokens.css). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("ada-skeleton rounded-sm", className)} />;
}

export function SkeletonText({ lines = 3, className }: { lines?: number; className?: string }) {
  const widths = ["w-[92%]", "w-[100%]", "w-[62%]", "w-[80%]"];
  return (
    <div aria-hidden className={cn("flex flex-col gap-2", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={cn("h-3.5", widths[i % widths.length])} />
      ))}
    </div>
  );
}

export type SkeletonCardVariant = "hero" | "standard" | "compact" | "list-row";

/** Same box model as the real StoryCard variants so loading causes no layout shift. */
export function StoryCardSkeleton({ variant = "standard" }: { variant?: SkeletonCardVariant }) {
  if (variant === "hero") {
    return <div aria-hidden className="ada-skeleton min-h-[300px] rounded-xl md:min-h-[340px]" />;
  }
  if (variant === "compact" || variant === "list-row") {
    return (
      <div aria-hidden className="flex items-start gap-3 py-3">
        {variant === "list-row" ? <Skeleton className="h-7 w-6 shrink-0" /> : null}
        <div className="flex-1">
          <SkeletonText lines={3} />
        </div>
        <Skeleton
          className={cn("shrink-0 rounded-md", variant === "list-row" ? "size-[72px]" : "size-[88px]")}
        />
      </div>
    );
  }
  return (
    <div aria-hidden className="overflow-hidden rounded-xl ada-card">
      <Skeleton className="aspect-[16/10] rounded-none" />
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-3 w-20" />
        <SkeletonText lines={3} />
        <Skeleton className="h-3 w-40" />
      </div>
    </div>
  );
}

/** Feed skeleton: `aria-busy` on the list, no spinner. */
export function FeedSkeleton({ count = 6, className }: { count?: number; className?: string }) {
  return (
    <div aria-busy="true" role="status" className={cn("grid gap-6 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {Array.from({ length: count }, (_, i) => (
        <StoryCardSkeleton key={i} />
      ))}
    </div>
  );
}
