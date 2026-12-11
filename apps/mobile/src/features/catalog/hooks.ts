import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { track, useDeviceState, useIsOnline } from "@/data";
import { qk } from "@/lib/cache-keys";
import { catalogApi } from "./client";

const MIN = 60_000;
const ck = {
  sources: (p: object) => ["catalog", "sources", p] as const,
  packages: () => ["catalog", "packages"] as const,
  package: (id: string) => ["catalog", "package", id] as const,
  search: (q: string) => ["catalog", "search", q] as const,
  suggestions: (p: object) => ["catalog", "suggestions", p] as const,
  me: () => ["catalog", "me"] as const,
};

export const useCatalogSources = (p: { category?: string; sort?: string } = {}) =>
  useQuery({
    queryKey: ck.sources(p),
    queryFn: ({ signal }) => catalogApi.sources({ ...p, limit: 200 }, signal),
    staleTime: 2 * MIN,
  });

export const useCatalogPackages = () =>
  useQuery({
    queryKey: ck.packages(),
    queryFn: ({ signal }) => catalogApi.packages(signal),
    staleTime: 2 * MIN,
  });

export const useCatalogPackage = (id: string) =>
  useQuery({
    queryKey: ck.package(id),
    queryFn: ({ signal }) => catalogApi.package(id, signal),
    staleTime: MIN,
  });

export const useCatalogSearch = (q: string) => {
  const term = q.trim();
  return useQuery({
    queryKey: ck.search(term),
    queryFn: ({ signal }) => catalogApi.search(term, signal),
    enabled: term.length >= 2,
    staleTime: MIN,
  });
};

export const useCatalogSuggestions = (p: { region?: string; district?: string; interests?: string[] }) =>
  useQuery({
    queryKey: ck.suggestions(p),
    queryFn: ({ signal }) => catalogApi.suggestions(p, signal),
    staleTime: 5 * MIN,
  });

/** Benim Ada'm: everything the device follows, resolved. Disabled offline so the cache keeps showing. */
export function useMyAda(enabled = true) {
  const online = useIsOnline();
  const { hasDevice } = useDeviceState();
  return useQuery({
    queryKey: ck.me(),
    queryFn: ({ signal }) => catalogApi.me(signal),
    enabled: enabled && online && hasDevice,
    staleTime: 30_000,
  });
}

/** Follow / unfollow a whole package, then refresh follows, My Ada, packages and the For You feed. */
export function useFollowPackage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; follow: boolean }) =>
      v.follow ? catalogApi.followPackage(v.id) : catalogApi.unfollowPackage(v.id),
    onSuccess: (_r, v) => {
      track("follow", { kind: "package", ref: v.id, on: v.follow });
      void qc.invalidateQueries({ queryKey: qk.device.follows() });
      void qc.invalidateQueries({ queryKey: ["catalog"] });
      void qc.invalidateQueries({ queryKey: ["stories"] });
      void qc.invalidateQueries({ queryKey: ["home"] });
    },
  });
}
