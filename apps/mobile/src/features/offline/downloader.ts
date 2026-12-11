import type { StoryCard } from "@ada/shared";
import { getNetworkStateAsync, NetworkStateType } from "expo-network";
import { useSyncExternalStore } from "react";
import { api, track } from "@/data";
import { readJson, writeJson } from "@/lib/storage";
import { DEFAULT_LIMIT_MB, pickPackageStories } from "./logic";
import { offlineStore } from "./store";

export interface OfflinePrefs {
  limitMb: number;
  wifiOnly: boolean;
}
const PREFS_KEY = "ada.offline.prefs";
export const loadOfflinePrefs = async (): Promise<OfflinePrefs> => {
  const v = await readJson<Partial<OfflinePrefs>>(PREFS_KEY, {});
  return {
    limitMb: typeof v.limitMb === "number" && v.limitMb > 0 ? v.limitMb : DEFAULT_LIMIT_MB,
    wifiOnly: v.wifiOnly === true,
  };
};
export const saveOfflinePrefs = (p: OfflinePrefs) => writeJson(PREFS_KEY, p);

/** Progress of the running download job (module-level so every screen shows the same bar). */
export interface JobState {
  groupId: string | null;
  done: number;
  total: number;
  error: "network" | "wifi" | "failed" | null;
}
const IDLE: JobState = { groupId: null, done: 0, total: 0, error: null };
let job: JobState = IDLE;
const subs = new Set<() => void>();
const set = (j: JobState) => {
  job = j;
  for (const s of subs) s();
};
export const useDownloadJob = (): JobState =>
  useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => job,
    () => IDLE,
  );

async function allowed(prefs: OfflinePrefs): Promise<JobState["error"]> {
  try {
    const s = await getNetworkStateAsync();
    if (s.isConnected === false || s.isInternetReachable === false) return "network";
    if (prefs.wifiOnly && s.type !== NetworkStateType.WIFI && s.type !== NetworkStateType.ETHERNET)
      return "wifi";
  } catch {
    /* unknown connectivity: try */
  }
  return null;
}

/** Downloads full story details (our own summary/synthesis content) into the offline store, then trims to the limit. */
export async function downloadGroup(
  group: { id: string; kind: "package" | "saved"; title: string },
  shortIds: readonly string[],
): Promise<{ stored: number; error: JobState["error"] }> {
  if (job.groupId) return { stored: 0, error: "failed" };
  const prefs = await loadOfflinePrefs();
  const block = await allowed(prefs);
  if (block) {
    set({ groupId: group.id, done: 0, total: 0, error: block });
    setTimeout(() => job.error === block && set(IDLE), 4000);
    return { stored: 0, error: block };
  }
  await offlineStore.upsertGroup(group);
  let stored = 0;
  set({ groupId: group.id, done: 0, total: shortIds.length, error: null });
  let error: JobState["error"] = null;
  for (const id of shortIds) {
    try {
      await offlineStore.putStory(group.id, await api.story(id));
      stored += 1;
    } catch {
      error = stored === 0 ? "network" : "failed";
      if (error === "network") break;
    }
    set({ groupId: group.id, done: stored, total: shortIds.length, error: null });
  }
  await offlineStore.trimTo(prefs.limitMb * 1024 * 1024);
  track("share", { kind: "offline_download", count: stored });
  set(error ? { ...job, error } : IDLE);
  if (error) setTimeout(() => set(IDLE), 4000);
  return { stored, error };
}

/** Collects the newest stories that belong to a package (sources, topics, districts, categories). */
export async function storiesForPackage(
  pkg: {
    sources: { id: string }[];
    topics: { slug: string }[];
    districts: { id: string }[];
    categories: { slug: string }[];
  },
  max = 20,
): Promise<StoryCard[]> {
  const pool = new Map<string, StoryCard>();
  const add = (items: StoryCard[]) => {
    for (const s of items) pool.set(s.shortId, s);
  };
  const jobs: Promise<unknown>[] = [
    api.latest({ limit: 50 }).then((p) => add(p.items)),
    ...pkg.categories.slice(0, 4).map((c) => api.category(c.slug, { limit: 20 }).then((p) => add(p.items))),
    ...pkg.topics.slice(0, 4).map((t) => api.topic(t.slug, { limit: 20 }).then((p) => add(p.items))),
    ...pkg.districts.slice(0, 3).map((d) => api.district(d.id, { limit: 20 }).then((p) => add(p.items))),
  ];
  await Promise.allSettled(jobs);
  return pickPackageStories(
    [...pool.values()],
    {
      sourceIds: pkg.sources.map((s) => s.id),
      topicSlugs: pkg.topics.map((t) => t.slug),
      districtIds: pkg.districts.map((d) => d.id),
      categories: pkg.categories.map((c) => c.slug),
    },
    max,
  );
}
