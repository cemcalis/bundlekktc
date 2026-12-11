import type { ApiClient, FeedScopeQuery, HomeQuery } from "@ada/shared";
import { type InfiniteData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { type Params, qk, snapshotKey } from "@/lib/cache-keys";
import { isStale } from "@/lib/format";
import { ApiError, api } from "./api";
import { useIsOnline } from "./network";
import { snapshots } from "./snapshots";

const MIN = 60_000;

export interface SnapshotResult<T> {
  data: T | undefined;
  /** ISO time of the data on screen (network or SQLite snapshot). */
  fetchedAt: string | null;
  fromSnapshot: boolean;
  /** Show the stale banner / dim the widget. */
  isStale: boolean;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  isRefreshing: boolean;
  refetch: () => Promise<unknown>;
}

/**
 * Network-first query with a durable SQLite snapshot behind it: the last good payload shows
 * instantly on a cold start or offline, with `fetchedAt` for the stale banner.
 */
export function useSnapshotQuery<T>(opts: {
  queryKey: readonly unknown[];
  snapshotKey: string;
  queryFn: (signal: AbortSignal) => Promise<T>;
  staleAfterMs: number;
  enabled?: boolean;
}): SnapshotResult<T> {
  const q = useQuery({
    queryKey: opts.queryKey,
    queryFn: async ({ signal }) => {
      const data = await opts.queryFn(signal);
      void snapshots.put(opts.snapshotKey, data);
      return data;
    },
    enabled: opts.enabled ?? true,
    staleTime: Math.min(opts.staleAfterMs, MIN),
  });
  const snap = useQuery({
    queryKey: ["snapshot", opts.snapshotKey],
    queryFn: () => snapshots.get<T>(opts.snapshotKey),
    enabled: q.data === undefined,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    meta: { persist: false },
  });
  const net = q.data !== undefined;
  const data = net ? q.data : snap.data?.payload;
  const fetchedAt = net ? new Date(q.dataUpdatedAt).toISOString() : (snap.data?.fetchedAt ?? null);
  const fromSnapshot = !net && snap.data != null;
  return {
    data,
    fetchedAt,
    fromSnapshot,
    isStale: data !== undefined && (fromSnapshot || q.isError || isStale(fetchedAt, opts.staleAfterMs)),
    isLoading: data === undefined && (q.isPending || snap.isPending) && !q.isError,
    isError: data === undefined && q.isError,
    error: q.error,
    isRefreshing: q.isFetching,
    refetch: q.refetch,
  };
}

export const useConfig = () =>
  useQuery({ queryKey: qk.config(), queryFn: ({ signal }) => api.config({ signal }), staleTime: 5 * MIN });

export function useHomeFeed(scope: HomeQuery = {}) {
  return useSnapshotQuery({
    queryKey: qk.home(scope as Params),
    snapshotKey: snapshotKey.home(scope as Params),
    queryFn: (signal) => api.home(scope, { signal }),
    staleAfterMs: 10 * MIN,
  });
}

export type StoryScope =
  | { kind: "latest" }
  | { kind: "breaking" }
  | { kind: "forYou" }
  | { kind: "category"; slug: string }
  | { kind: "topic"; slug: string }
  | { kind: "district"; id: string };

/** Cursor-paginated story listing (Akış latest, category tabs, hubs). */
export function useStoryList(
  scope: StoryScope,
  q: Partial<FeedScopeQuery> = {},
  opts: { enabled?: boolean } = {},
) {
  const name =
    "slug" in scope
      ? `${scope.kind}:${scope.slug}`
      : "id" in scope
        ? `${scope.kind}:${scope.id}`
        : scope.kind;
  return useInfiniteQuery({
    queryKey: qk.stories(name, q as Params),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      const query = { ...q, cursor: pageParam };
      switch (scope.kind) {
        case "latest":
          return api.latest(query, { signal });
        case "breaking":
          return api.breaking(query);
        case "forYou":
          return api.forYou(query);
        case "category":
          return api.category(scope.slug, query, { signal });
        case "topic":
          return api.topic(scope.slug, query);
        case "district":
          return api.district(scope.id, query);
      }
    },
    enabled: opts.enabled ?? true,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    select: (d: InfiniteData<Awaited<ReturnType<typeof api.latest>>>) => ({
      stories: d.pages.flatMap((p) => p.items),
      meta: d.pages[0]?.meta,
    }),
  });
}

export const useStory = (ref: string) =>
  useQuery({ queryKey: qk.story(ref), queryFn: ({ signal }) => api.story(ref, { signal }), enabled: !!ref });
export const useArticle = (ref: string) =>
  useQuery({
    queryKey: qk.article(ref),
    queryFn: ({ signal }) => api.article(ref, { signal }),
    enabled: !!ref,
  });
export const useSources = () =>
  useQuery({ queryKey: qk.sources(), queryFn: () => api.sources(), staleTime: 10 * MIN });
export const useTopics = () =>
  useQuery({ queryKey: qk.topics(), queryFn: () => api.topics(), staleTime: 10 * MIN });

export function useSearch(q: string, enabled = true) {
  const text = q.trim();
  return useQuery({
    queryKey: qk.search(text),
    queryFn: ({ signal }) => api.search({ q: text }, { signal }),
    enabled: enabled && text.length >= 2,
    staleTime: 30_000,
    meta: { persist: false },
  });
}
export const useSuggest = (q: string) =>
  useQuery({
    queryKey: qk.suggest(q),
    queryFn: ({ signal }) => api.suggest(q.trim(), { signal }),
    enabled: q.trim().length >= 2,
    staleTime: 60_000,
    meta: { persist: false },
  });

export type ServiceKind =
  | "weather"
  | "fx"
  | "gold"
  | "prayer"
  | "pharmacies"
  | "holidays"
  | "emergency"
  | "outages";
export type ServiceData = { [K in ServiceKind]: Awaited<ReturnType<ApiClient["services"][K]>> };
const SERVICE_TTL: Record<ServiceKind, number> = {
  weather: 30 * MIN,
  fx: 15 * MIN,
  gold: 15 * MIN,
  prayer: 24 * 60 * MIN,
  pharmacies: 4 * 60 * MIN,
  holidays: 24 * 60 * MIN,
  emergency: 24 * 60 * MIN,
  outages: 30 * MIN,
};

/** Rehber widgets: snapshot-backed so the last good value shows offline (with "Eski veri"). */
export function useService<K extends ServiceKind>(kind: K, p: { district?: string | null } = {}) {
  const district = p.district ?? undefined;
  return useSnapshotQuery<ServiceData[K]>({
    queryKey: qk.service(kind, { district }),
    snapshotKey: snapshotKey.service(kind, { district }),
    staleAfterMs: SERVICE_TTL[kind],
    queryFn: async () => (await fetchService(kind, district)) as ServiceData[K],
  });
}

async function fetchService(kind: ServiceKind, district: string | undefined) {
  const s = api.services;
  switch (kind) {
    case "weather":
      return s.weather({ district });
    case "fx":
      return s.fx();
    case "gold":
      return s.gold();
    case "prayer":
      return s.prayer({ district });
    case "pharmacies":
      return s.pharmacies({ district });
    case "holidays":
      return s.holidays();
    case "emergency":
      return s.emergency();
    case "outages":
      return s.outages();
  }
}

export function useDigest(edition?: "morning" | "evening") {
  return useSnapshotQuery({
    queryKey: qk.digest("today", edition ?? "auto"),
    snapshotKey: snapshotKey.digest(edition ?? "auto"),
    queryFn: () => api.digest.today(edition),
    staleAfterMs: 60 * MIN,
  });
}

/** True while the API says a story/article is gone (410). */
export const isGone = (e: unknown) => e instanceof ApiError && e.status === 410;
export { useIsOnline };
export function useRefetchOnReconnect(refetch: () => unknown): void {
  const online = useIsOnline();
  // Keep the latest callback in a ref: callers pass a fresh closure each render, and depending on it here
  // re-ran the effect after every refetch-triggered render (an endless /v1/feed/home loop). Fire only when
  // the connection comes back, never on mount.
  const latest = useRef(refetch);
  latest.current = refetch;
  const was = useRef(online);
  useEffect(() => {
    if (online && !was.current) void latest.current();
    was.current = online;
  }, [online]);
}
