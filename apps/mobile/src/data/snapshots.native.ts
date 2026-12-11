import { openDatabaseAsync, type SQLiteDatabase } from "expo-sqlite";
import type { SavedStory, Snapshot, SnapshotStore } from "./snapshots-types";

let dbPromise: Promise<SQLiteDatabase> | null = null;

function db(): Promise<SQLiteDatabase> {
  dbPromise ??= (async () => {
    const d = await openDatabaseAsync("ada-offline.db");
    await d.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS snapshots (
        key TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL, fetched_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS saved (
        short_id TEXT PRIMARY KEY NOT NULL, subject TEXT NOT NULL, payload TEXT NOT NULL, saved_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS saved_at_idx ON saved (saved_at DESC);
    `);
    return d;
  })();
  return dbPromise;
}

export const snapshots: SnapshotStore = {
  async get<T>(key: string) {
    try {
      const row = await (await db()).getFirstAsync<{ payload: string; fetched_at: string }>(
        "SELECT payload, fetched_at FROM snapshots WHERE key = ?",
        key,
      );
      return row ? ({ payload: JSON.parse(row.payload), fetchedAt: row.fetched_at } as Snapshot<T>) : null;
    } catch {
      return null;
    }
  },
  async put(key, payload) {
    const fetchedAt = new Date().toISOString();
    try {
      await (await db()).runAsync(
        "INSERT INTO snapshots (key, payload, fetched_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, fetched_at = excluded.fetched_at",
        key,
        JSON.stringify(payload),
        fetchedAt,
      );
    } catch {
      /* snapshots are best effort */
    }
    return fetchedAt;
  },
  async listSaved() {
    try {
      const rows = await (await db()).getAllAsync<{
        subject: string;
        short_id: string;
        payload: string;
        saved_at: string;
      }>("SELECT subject, short_id, payload, saved_at FROM saved ORDER BY saved_at DESC");
      return rows.map(
        (r): SavedStory => ({
          subject: r.subject === "article" ? "article" : "story",
          shortId: r.short_id,
          card: JSON.parse(r.payload),
          savedAt: r.saved_at,
        }),
      );
    } catch {
      return [];
    }
  },
  async putSaved(item) {
    await (await db()).runAsync(
      "INSERT OR REPLACE INTO saved (short_id, subject, payload, saved_at) VALUES (?, ?, ?, ?)",
      item.shortId,
      item.subject,
      JSON.stringify(item.card),
      item.savedAt,
    );
  },
  async removeSaved(shortId) {
    await (await db()).runAsync("DELETE FROM saved WHERE short_id = ?", shortId);
  },
  async clearAll() {
    const d = await db();
    await d.execAsync("DELETE FROM snapshots; DELETE FROM saved;");
  },
};
