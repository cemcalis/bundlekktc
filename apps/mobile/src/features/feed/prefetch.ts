import type { StoryCard } from "@ada/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useEffect } from "react";
import { resolveImageUrl } from "@/components/AdaImage";
import { api } from "@/data";
import { qk } from "@/lib/cache-keys";
import { prefetchPlan } from "./prefetch-plan";

/**
 * Warms the query cache and the image cache once per first-card set, after the first paint settles (never competes with
 * the first paint or a scroll). Failures are ignored: this is a hint, not data the screen depends on.
 */
export function usePrefetchAhead(list: readonly StoryCard[]) {
  const qc = useQueryClient();
  const firstId = list[0]?.id;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per first card, not per list identity
  useEffect(() => {
    if (!firstId) return;
    const plan = prefetchPlan(list);
    // 700 ms: after the first paint and the entrance animations, before the user can tap a second card.
    const timer = setTimeout(() => {
      for (const ref of plan.storyRefs) {
        void qc.prefetchQuery({
          queryKey: qk.story(ref),
          queryFn: ({ signal }) => api.story(ref, { signal }),
        });
      }
      void Image.prefetch(plan.imageUrls.map(resolveImageUrl), "memory-disk").catch(() => {});
    }, 700);
    return () => clearTimeout(timer);
  }, [firstId, qc]);
}
