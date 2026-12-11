import { notFound } from "next/navigation";

/** Items per hub page (divisible by 2 and 3 so the grid never ends on a ragged row). */
export const HUB_PAGE_SIZE = 18;
/** Deepest page we render at all; the API is cursor based, so page n costs n-1 cached fetches. */
export const HUB_MAX_PAGE = 12;
/** Pages up to here stay indexable (self canonical); deeper ones are noindex,follow (BRIEF §15). */
export const HUB_INDEX_MAX_PAGE = 5;

export function parsePage(raw: string | string[] | undefined): number {
  const v = Array.isArray(raw) ? raw[0] : raw;
  const n = v ? Number.parseInt(v, 10) : 1;
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, HUB_MAX_PAGE + 1);
}

/**
 * Crawlable `?page=n` on top of cursor pagination: walk the cursors up to page n.
 * Pages beyond the end or beyond HUB_MAX_PAGE are 404.
 */
export async function loadPage<T extends { nextCursor: string | null }>(
  fetchPage: (cursor?: string) => Promise<T>,
  page: number,
): Promise<T> {
  if (page > HUB_MAX_PAGE) notFound();
  let cursor: string | undefined;
  for (let i = 1; i < page; i++) {
    const res = await fetchPage(cursor);
    if (!res.nextCursor) notFound();
    cursor = res.nextCursor;
  }
  return fetchPage(cursor);
}

export const hubRobotsFor = (page: number, itemCount: number, apiRobots: string) =>
  itemCount === 0 || page > HUB_INDEX_MAX_PAGE ? "noindex,follow" : apiRobots;
