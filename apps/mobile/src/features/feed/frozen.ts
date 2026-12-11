import { useEffect, useRef, useState } from "react";

/**
 * Keeps the visible list steady while the user reads: fresh data that arrives while they are scrolled
 * down is held back and surfaced as a "n yeni haber" pill; at the top it is applied immediately.
 */
export function useFrozenList<T extends { id: string }>(
  live: readonly T[],
  scrolledDown: boolean,
  /** A different list altogether (tab, sort order): apply it at once instead of holding it back as "new". */
  listKey = "",
): { shown: readonly T[]; pending: number; apply: () => void } {
  const [shown, setShown] = useState<readonly T[]>(live);
  const initial = useRef(true);
  const lastKey = useRef(listKey);
  useEffect(() => {
    if (lastKey.current !== listKey) {
      lastKey.current = listKey;
      setShown(live);
      return;
    }
    if (initial.current || shown.length === 0) {
      if (live.length > 0) initial.current = false;
      setShown(live);
      return;
    }
    if (!scrolledDown) setShown(live);
  }, [live, scrolledDown, shown.length, listKey]);
  const pending = countNew(shown, live);
  return { shown, pending, apply: () => setShown(live) };
}

/** Number of live stories that sit above the story the user currently has first. */
export function countNew(shown: readonly { id: string }[], live: readonly { id: string }[]): number {
  const first = shown[0]?.id;
  if (!first) return 0;
  const at = live.findIndex((s) => s.id === first);
  if (at > 0) return at;
  if (at === -1) {
    const known = new Set(shown.map((s) => s.id));
    return live.filter((s) => !known.has(s.id)).length;
  }
  return 0;
}
