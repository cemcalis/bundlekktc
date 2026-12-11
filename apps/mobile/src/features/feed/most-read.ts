import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { API_URL } from "@/lib/env";

/**
 * Short ids of the stories readers really opened most in the last 48 h (`/v1/services/most-read`, min reads applied
 * server side). Any failure is an empty set: no label is better than a guessed one, and the feed never waits for it.
 */
async function fetchMostRead(signal: AbortSignal): Promise<string[]> {
  const res = await fetch(`${API_URL.replace(/\/+$/, "")}/v1/services/most-read`, { signal });
  if (!res.ok) return [];
  const body = (await res.json()) as { items?: { shortId?: unknown }[] };
  return (body.items ?? []).map((i) => i.shortId).filter((x): x is string => typeof x === "string");
}

export function useMostRead(enabled = true): ReadonlySet<string> {
  const q = useQuery({
    queryKey: ["most-read"],
    queryFn: ({ signal }) => fetchMostRead(signal),
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
    meta: { persist: false },
  });
  return useMemo(() => new Set(q.data ?? []), [q.data]);
}
