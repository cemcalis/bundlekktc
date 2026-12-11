import type { StoryDetail } from "@ada/shared";
import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import { planTrim, utf8Bytes } from "./logic";
import type { DownloadGroup, OfflineStoreApi } from "./types";

let dbp: Promise<SQLiteDatabase> | null = null;
const db = () =>
  (dbp ??= (async () => {
    const d = await openDatabaseAsync("ada-downloads.db");
    await d.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS dl_groups (id TEXT PRIMARY KEY NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS dl_stories (short_id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL, bytes INTEGER NOT NULL, saved_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS dl_links (group_id TEXT NOT NULL, short_id TEXT NOT NULL, PRIMARY KEY (group_id, short_id));
      CREATE INDEX IF NOT EXISTS dl_links_story ON dl_links (short_id);
    `);
    return d;
  })());

const dropOrphans = async (d: SQLiteDatabase) => {
  await d.runAsync("DELETE FROM dl_stories WHERE short_id NOT IN (SELECT short_id FROM dl_links)");
};

export const offlineStore: OfflineStoreApi = {
  async upsertGroup(g) {
    await (await db()).runAsync(
      "INSERT INTO dl_groups (id, kind, title, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title",
      g.id,
      g.kind,
      g.title,
      new Date().toISOString(),
    );
  },
  async putStory(groupId, d: StoryDetail) {
    const payload = JSON.stringify(d);
    const bytes = utf8Bytes(payload);
    const h = await db();
    await h.runAsync(
      "INSERT INTO dl_stories (short_id, payload, bytes, saved_at) VALUES (?, ?, ?, ?) ON CONFLICT(short_id) DO UPDATE SET payload = excluded.payload, bytes = excluded.bytes, saved_at = excluded.saved_at",
      d.shortId,
      payload,
      bytes,
      new Date().toISOString(),
    );
    await h.runAsync("INSERT OR IGNORE INTO dl_links (group_id, short_id) VALUES (?, ?)", groupId, d.shortId);
    return bytes;
  },
  async getStory(shortId) {
    try {
      const r = await (await db()).getFirstAsync<{ payload: string }>(
        "SELECT payload FROM dl_stories WHERE short_id = ?",
        shortId,
      );
      return r ? (JSON.parse(r.payload) as StoryDetail) : null;
    } catch {
      return null;
    }
  },
  async listGroups() {
    const rows = await (await db()).getAllAsync<{
      id: string;
      kind: string;
      title: string;
      created_at: string;
      n: number;
      b: number | null;
    }>(`SELECT g.id, g.kind, g.title, g.created_at, COUNT(s.short_id) AS n, SUM(s.bytes) AS b
        FROM dl_groups g LEFT JOIN dl_links l ON l.group_id = g.id LEFT JOIN dl_stories s ON s.short_id = l.short_id
        GROUP BY g.id ORDER BY g.created_at DESC`);
    return rows.map(
      (r): DownloadGroup => ({
        id: r.id,
        kind: r.kind === "saved" ? "saved" : "package",
        title: r.title,
        createdAt: r.created_at,
        count: r.n,
        bytes: r.b ?? 0,
      }),
    );
  },
  async listStories(groupId) {
    const rows = await (await db()).getAllAsync<{ payload: string }>(
      "SELECT s.payload FROM dl_stories s JOIN dl_links l ON l.short_id = s.short_id WHERE l.group_id = ? ORDER BY s.saved_at DESC",
      groupId,
    );
    return rows.map((r) => JSON.parse(r.payload) as StoryDetail);
  },
  async usage() {
    const r = await (await db()).getFirstAsync<{ n: number; b: number | null }>(
      "SELECT COUNT(*) AS n, SUM(bytes) AS b FROM dl_stories",
    );
    return { count: r?.n ?? 0, bytes: r?.b ?? 0 };
  },
  async deleteGroup(id) {
    const h = await db();
    await h.runAsync("DELETE FROM dl_links WHERE group_id = ?", id);
    await h.runAsync("DELETE FROM dl_groups WHERE id = ?", id);
    await dropOrphans(h);
  },
  async clearAll() {
    await (await db()).execAsync("DELETE FROM dl_links; DELETE FROM dl_groups; DELETE FROM dl_stories;");
  },
  async trimTo(limitBytes) {
    const h = await db();
    const rows = await h.getAllAsync<{ short_id: string; bytes: number; saved_at: string }>(
      "SELECT short_id, bytes, saved_at FROM dl_stories",
    );
    const drop = planTrim(
      rows.map((r) => ({ shortId: r.short_id, bytes: r.bytes, savedAt: r.saved_at })),
      limitBytes,
    );
    for (const id of drop) {
      await h.runAsync("DELETE FROM dl_stories WHERE short_id = ?", id);
      await h.runAsync("DELETE FROM dl_links WHERE short_id = ?", id);
    }
    return drop.length;
  },
};
