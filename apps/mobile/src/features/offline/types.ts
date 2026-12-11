import type { StoryDetail } from "@ada/shared";

export type GroupKind = "package" | "saved";
export interface DownloadGroup {
  id: string;
  kind: GroupKind;
  title: string;
  createdAt: string;
  count: number;
  bytes: number;
}
export interface OfflineStoreApi {
  upsertGroup(g: { id: string; kind: GroupKind; title: string }): Promise<void>;
  putStory(groupId: string, d: StoryDetail): Promise<number>;
  getStory(shortId: string): Promise<StoryDetail | null>;
  listGroups(): Promise<DownloadGroup[]>;
  listStories(groupId: string): Promise<StoryDetail[]>;
  usage(): Promise<{ bytes: number; count: number }>;
  deleteGroup(id: string): Promise<void>;
  clearAll(): Promise<void>;
  /** Delete the oldest stories until the total fits; returns how many were removed. */
  trimTo(limitBytes: number): Promise<number>;
}
