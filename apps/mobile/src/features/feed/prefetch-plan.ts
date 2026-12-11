import type { StoryCard } from "@ada/shared";

/** What to warm after the first cards are on screen: the first Story page (one tap away) and the next few images. */
export interface PrefetchPlan {
  storyRefs: string[];
  imageUrls: string[];
}

const refOf = (x: { slug: string; shortId: string }) => `${x.slug}-${x.shortId}`; // same ref the Story route uses (features/common/nav.ts)

/** Pick up to `stories` Story refs and `images` image urls from the top of the list (pure: tested without React). */
export function prefetchPlan(list: readonly StoryCard[], stories = 2, images = 6): PrefetchPlan {
  return {
    storyRefs: list.slice(0, stories).map(refOf),
    imageUrls: list
      .slice(0, images)
      .map((s) => s.image?.src)
      .filter((u): u is string => !!u),
  };
}
