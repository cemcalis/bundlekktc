import type { StoryCard } from "@ada/shared";

export interface Snapshot<T> {
  payload: T;
  /** ISO time the payload was fetched from the API. Drives the "stale" banner. */
  fetchedAt: string;
}

export interface SavedStory {
  subject: "story" | "article";
  shortId: string;
  /** Card as it looked when saved, so the saved list works offline. */
  card: StoryCard;
  savedAt: string;
}

/**
 * Durable offline store: last feed/digest/services snapshots + saved stories.
 * Native = expo-sqlite (snapshots.native.ts); web (Expo-web QA only) = AsyncStorage (snapshots.ts).
 */
export interface SnapshotStore {
  get<T>(key: string): Promise<Snapshot<T> | null>;
  put(key: string, payload: unknown): Promise<string>;
  listSaved(): Promise<SavedStory[]>;
  putSaved(item: SavedStory): Promise<void>;
  removeSaved(shortId: string): Promise<void>;
  /** Used by "delete my data". */
  clearAll(): Promise<void>;
}
