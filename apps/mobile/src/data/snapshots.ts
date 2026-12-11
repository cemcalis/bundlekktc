import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SavedStory, Snapshot, SnapshotStore } from "./snapshots-types";

/** Web / fallback implementation (Expo-web is a QA target, the public site is the Next.js app). */
const SNAP = "ada.snap.";
const SAVED = "ada.saved";

async function readSaved(): Promise<SavedStory[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED);
    return raw ? (JSON.parse(raw) as SavedStory[]) : [];
  } catch {
    return [];
  }
}

export const snapshots: SnapshotStore = {
  async get<T>(key: string) {
    try {
      const raw = await AsyncStorage.getItem(SNAP + key);
      return raw ? (JSON.parse(raw) as Snapshot<T>) : null;
    } catch {
      return null;
    }
  },
  async put(key, payload) {
    const fetchedAt = new Date().toISOString();
    try {
      await AsyncStorage.setItem(SNAP + key, JSON.stringify({ payload, fetchedAt }));
    } catch {
      /* quota: snapshots are best effort */
    }
    return fetchedAt;
  },
  listSaved: async () => (await readSaved()).sort((a, b) => b.savedAt.localeCompare(a.savedAt)),
  async putSaved(item) {
    const rest = (await readSaved()).filter((s) => s.shortId !== item.shortId);
    await AsyncStorage.setItem(SAVED, JSON.stringify([item, ...rest]));
  },
  async removeSaved(shortId) {
    const rest = (await readSaved()).filter((s) => s.shortId !== shortId);
    await AsyncStorage.setItem(SAVED, JSON.stringify(rest));
  },
  async clearAll() {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(SNAP) || k === SAVED);
    await AsyncStorage.multiRemove(keys);
  },
};
