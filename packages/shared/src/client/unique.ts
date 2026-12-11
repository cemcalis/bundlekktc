/**
 * Defensive client-side dedupe for story / article lists built from several pages or shelves.
 * The API never repeats a story inside one session (see docs/DEDUPE.md); this is the belt to that suspender:
 * a repeated `id` keeps its first occurrence, order is preserved, and the input array is returned untouched
 * (same reference, no allocation) when there is nothing to drop.
 */
export function uniqueById<T extends { id: string }>(items: readonly T[] | null | undefined): T[] {
  if (!items) return [];
  const seen = new Set<string>();
  let dropped = false;
  const out: T[] = [];
  for (const it of items) {
    if (seen.has(it.id)) {
      dropped = true;
      continue;
    }
    seen.add(it.id);
    out.push(it);
  }
  return dropped ? out : (items as T[]);
}
