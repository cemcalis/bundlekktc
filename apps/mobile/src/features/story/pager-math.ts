/**
 * Story pager math (pure, tested). The pager shows the stories of the list the reader came from;
 * index 0 is the first story of that list. Neighbours are preloaded, everything else stays unmounted.
 */
export const clampIndex = (i: number, n: number): number => (n <= 0 ? 0 : Math.min(Math.max(0, i), n - 1));

/** Index of `ref` in the list, or -1. */
export const indexOfRef = (refs: readonly string[], ref: string): number => refs.indexOf(ref);

/** Step by `dir` (+1 next, -1 previous); null at either end (no wrap: the end of a list is a real end). */
export function stepIndex(index: number, dir: 1 | -1, n: number): number | null {
  const next = index + dir;
  return next < 0 || next >= n ? null : next;
}

/** Indices that must be mounted: the active page and `radius` neighbours on each side (preload). */
export function windowIndices(index: number, n: number, radius = 1): number[] {
  const out: number[] = [];
  for (let i = index - radius; i <= index + radius; i++) if (i >= 0 && i < n) out.push(i);
  return out;
}

export const inWindow = (i: number, index: number, radius = 1): boolean => Math.abs(i - index) <= radius;

/**
 * Pager list for a story opened from a feed: the feed's order when the opened story is part of it,
 * otherwise just that story. Capped around the opened story so a long feed stays cheap.
 */
export function buildPagerList(
  feed: readonly string[],
  openedRef: string,
  cap = 40,
): { refs: string[]; index: number } {
  const at = feed.indexOf(openedRef);
  if (at < 0) return { refs: [openedRef], index: 0 };
  const start = Math.max(0, at - Math.floor(cap / 4));
  const refs = feed.slice(start, start + cap);
  return { refs, index: at - start };
}

/** Neighbour refs for prefetch. */
export function neighbours(refs: readonly string[], index: number) {
  return { prev: refs[index - 1] ?? null, next: refs[index + 1] ?? null };
}

/** "3 / 12" position label, or null for a single story (no pager chrome needed). */
export function positionLabel(index: number, n: number): string | null {
  return n > 1 ? `${index + 1} / ${n}` : null;
}
