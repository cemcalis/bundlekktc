"use client";

import type { ApiClient, FeedScopeQuery, StoryListing } from "@ada/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getBrowserApi } from "./client";

/** Client-side data hooks (interactivity only; first paint always comes from server components). */

export function useConfigQuery() {
  return useQuery({
    queryKey: ["config"],
    queryFn: ({ signal }) => getBrowserApi().config({ signal }),
    staleTime: 300_000,
  });
}

/** "Daha fazla haber": cursor pagination on top of a server-rendered first page. */
export function useStoriesInfinite(
  scope: Partial<Omit<FeedScopeQuery, "cursor">> & { category?: string },
  initial?: StoryListing,
) {
  return useInfiniteQuery({
    queryKey: ["stories", scope],
    initialPageParam: initial?.nextCursor ?? undefined,
    queryFn: ({ pageParam, signal }) => {
      const api = getBrowserApi();
      const q = { ...scope, cursor: pageParam ?? undefined } as Partial<FeedScopeQuery>;
      return scope.category ? api.category(scope.category, q, { signal }) : api.latest(q, { signal });
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // The server already rendered page 1: start from the cursor and seed the cache with it.
    ...(initial ? { initialData: { pages: [initial], pageParams: [undefined] } } : {}),
  });
}

export function useSuggest(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: ["suggest", term],
    queryFn: ({ signal }) => getBrowserApi().suggest(term, { signal }),
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useSearch(q: string, type?: string) {
  const term = q.trim();
  return useQuery({
    queryKey: ["search", term, type],
    queryFn: ({ signal }) =>
      getBrowserApi().search(
        { q: term, ...(type ? { type } : {}) } as Parameters<ReturnType<typeof getBrowserApi>["search"]>[0],
        { signal },
      ),
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
  });
}

export type ServiceKind =
  | "weather"
  | "fx"
  | "gold"
  | "prayer"
  | "pharmacies"
  | "holidays"
  | "emergency"
  | "outages";
type ServiceData = { [K in ServiceKind]: Awaited<ReturnType<ApiClient["services"][K]>> };

function fetchService(kind: ServiceKind, params?: { district?: string }): Promise<unknown> {
  const s = getBrowserApi().services;
  switch (kind) {
    case "weather":
      return s.weather(params);
    case "prayer":
      return s.prayer(params);
    case "pharmacies":
      return s.pharmacies(params);
    case "fx":
      return s.fx();
    case "gold":
      return s.gold();
    case "holidays":
      return s.holidays();
    case "emergency":
      return s.emergency();
    case "outages":
      return s.outages();
  }
}

/** Rehber widgets: one hook per service kind, refreshed on a calm 2-minute stale window. */
export function useService<K extends ServiceKind>(kind: K, params?: { district?: string }) {
  return useQuery<ServiceData[K]>({
    queryKey: ["service", kind, params],
    queryFn: () => fetchService(kind, params) as Promise<ServiceData[K]>,
    staleTime: 120_000,
  });
}
