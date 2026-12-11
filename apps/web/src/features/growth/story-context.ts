"use client";

import { useEffect, useSyncExternalStore } from "react";

/** What the open story offers (set by the story page): a live timeline makes "follow this story in a widget" fit. */
let ctx = { hasTimeline: false };
const subs = new Set<() => void>();
export function useStoryContext() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => ctx,
    () => ctx,
  );
}
/** Render inside a story page: `<StoryGrowthHint hasTimeline />`. */
export function StoryGrowthHint({ hasTimeline }: { hasTimeline: boolean }) {
  useEffect(() => {
    ctx = { hasTimeline };
    for (const f of subs) f();
    return () => {
      ctx = { hasTimeline: false };
      for (const f of subs) f();
    };
  }, [hasTimeline]);
  return null;
}
