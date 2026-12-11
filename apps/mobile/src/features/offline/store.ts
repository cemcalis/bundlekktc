import type { StoryDetail } from "@ada/shared";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { planTrim, utf8Bytes } from "./logic";
import type { DownloadGroup, OfflineStoreApi } from "./types";

/** Web / fallback implementation on AsyncStorage (Expo-web is a QA target). Native uses store.native.ts. */
interface Blob {
  groups: Record<
    string,
    { id: string; kind: "package" | "saved"; title: string; createdAt: string; ids: string[] }
  >;
  stories: Record<string, { payload: StoryDetail; bytes: number; savedAt: string }>;
}
const KEY = "ada.downloads.v1";
const read = async (): Promise<Blob> => {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Blob) : { groups: {}, stories: {} };
  } catch {
    return { groups: {}, stories: {} };
  }
};
const write = async (b: Blob) => {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* quota: best effort */
  }
};
const prune = (b: Blob) => {
  const linked = new Set(Object.values(b.groups).flatMap((g) => g.ids));
  for (const id of Object.keys(b.stories)) if (!linked.has(id)) delete b.stories[id];
};

export const offlineStore: OfflineStoreApi = {
  async upsertGroup(g) {
    const b = await read();
    b.groups[g.id] = { ...(b.groups[g.id] ?? { createdAt: new Date().toISOString(), ids: [] }), ...g };
    await write(b);
  },
  async putStory(groupId, d) {
    const b = await read();
    const bytes = utf8Bytes(JSON.stringify(d));
    b.stories[d.shortId] = { payload: d, bytes, savedAt: new Date().toISOString() };
    const g = b.groups[groupId];
    if (g && !g.ids.includes(d.shortId)) g.ids.push(d.shortId);
    await write(b);
    return bytes;
  },
  async getStory(shortId) {
    return (await read()).stories[shortId]?.payload ?? null;
  },
  async listGroups() {
    const b = await read();
    return Object.values(b.groups)
      .map(
        (g): DownloadGroup => ({
          id: g.id,
          kind: g.kind,
          title: g.title,
          createdAt: g.createdAt,
          count: g.ids.filter((i) => b.stories[i]).length,
          bytes: g.ids.reduce((n, i) => n + (b.stories[i]?.bytes ?? 0), 0),
        }),
      )
      .sort((a, c) => c.createdAt.localeCompare(a.createdAt));
  },
  async listStories(groupId) {
    const b = await read();
    return (b.groups[groupId]?.ids ?? []).flatMap((i) => (b.stories[i] ? [b.stories[i].payload] : []));
  },
  async usage() {
    const v = Object.values((await read()).stories);
    return { count: v.length, bytes: v.reduce((n, s) => n + s.bytes, 0) };
  },
  async deleteGroup(id) {
    const b = await read();
    delete b.groups[id];
    prune(b);
    await write(b);
  },
  async clearAll() {
    await write({ groups: {}, stories: {} });
  },
  async trimTo(limit) {
    const b = await read();
    const drop = planTrim(
      Object.entries(b.stories).map(([shortId, s]) => ({ shortId, bytes: s.bytes, savedAt: s.savedAt })),
      limit,
    );
    for (const id of drop) {
      delete b.stories[id];
      for (const g of Object.values(b.groups)) g.ids = g.ids.filter((x) => x !== id);
    }
    await write(b);
    return drop.length;
  },
};
