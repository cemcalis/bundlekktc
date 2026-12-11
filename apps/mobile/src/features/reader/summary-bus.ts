import type { StoryCard } from "@ada/shared";
import { useSyncExternalStore } from "react";

type Target = Pick<StoryCard, "shortId" | "slug" | "headline"> | null;
let current: Target = null;
const subs = new Set<() => void>();
const emit = () => {
  for (const s of subs) s();
};

/** The card "Özet" pill calls this; one <SummaryHost/> in the root layout renders the sheet. */
export const openSummary = (s: NonNullable<Target>) => {
  current = s;
  emit();
};
export const closeSummary = () => {
  current = null;
  emit();
};
export const useSummaryTarget = (): Target =>
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => current,
    () => null,
  );
