"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

/** Client twin of most-read.ts for lists that load after hydration. Failure = empty set = no labels. */
export function useMostRead(): ReadonlySet<string> {
  const q = useQuery({
    queryKey: ["most-read"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/v1/services/most-read", { signal });
      if (!res.ok) return [] as string[];
      const j = (await res.json()) as { items?: { shortId?: unknown }[] };
      return (j.items ?? []).map((i) => i.shortId).filter((x): x is string => typeof x === "string");
    },
    staleTime: 300_000,
    retry: false,
  });
  return useMemo(() => new Set(q.data ?? []), [q.data]);
}
