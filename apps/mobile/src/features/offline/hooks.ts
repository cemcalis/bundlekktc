import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { loadOfflinePrefs, type OfflinePrefs, saveOfflinePrefs } from "./downloader";
import { offlineStore } from "./store";

const KEY = ["offline"] as const;

export const useDownloadGroups = () =>
  useQuery({
    queryKey: [...KEY, "groups"],
    queryFn: () => offlineStore.listGroups(),
    meta: { persist: false },
  });
export const useOfflineUsage = () =>
  useQuery({ queryKey: [...KEY, "usage"], queryFn: () => offlineStore.usage(), meta: { persist: false } });
export const useGroupStories = (id: string | null) =>
  useQuery({
    queryKey: [...KEY, "stories", id],
    queryFn: () => offlineStore.listStories(id ?? ""),
    enabled: !!id,
    meta: { persist: false },
  });
/** The stored copy of one story (null when it was never downloaded). */
export const useOfflineStory = (shortId: string, enabled = true) =>
  useQuery({
    queryKey: [...KEY, "story", shortId],
    queryFn: () => offlineStore.getStory(shortId),
    enabled: enabled && !!shortId,
    meta: { persist: false },
  });

export function useRefreshOffline() {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: KEY }), [qc]);
}

export function useOfflinePrefs() {
  const [prefs, setPrefs] = useState<OfflinePrefs>({ limitMb: 100, wifiOnly: false });
  useEffect(() => {
    void loadOfflinePrefs().then(setPrefs);
  }, []);
  const update = useCallback((patch: Partial<OfflinePrefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      void saveOfflinePrefs(next);
      return next;
    });
  }, []);
  return { prefs, update };
}
