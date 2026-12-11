import { randomBytes } from "node:crypto";
import { newId, nowIso } from "../../db/util";
import type { Deps } from "../content/types";

/** In-app notification inbox ("Bildirimler"): missed pushes are never lost, read state is per device. */
export interface InboxItem {
  id: string;
  tier: string;
  title: string;
  body: string;
  image: string | null;
  path: string | null;
  shortId: string | null;
  createdAt: string;
  readAt: string | null;
  /** false when the OS push was held back (quiet hours, daily cap, no permission): the inbox is the only copy. */
  pushed: boolean;
  suppressed: string | null;
}

interface InboxRow {
  id: string;
  tier: string;
  title: string;
  body: string;
  image: string | null;
  path: string | null;
  story_short_id: string | null;
  created_at: string;
  read_at: string | null;
  pushed: number;
  suppressed: string | null;
}

const toItem = (r: InboxRow): InboxItem => ({
  id: r.id,
  tier: r.tier,
  title: r.title,
  body: r.body,
  image: r.image,
  path: r.path,
  shortId: r.story_short_id,
  createdAt: r.created_at,
  readAt: r.read_at,
  pushed: r.pushed === 1,
  suppressed: r.suppressed,
});

export const INBOX_MAX_PER_DEVICE = 200;

export interface InboxInsert {
  deviceId: string;
  campaignId: string | null;
  tier: string;
  title: string;
  body: string;
  image?: string | null;
  path?: string | null;
  shortId?: string | null;
  pushed: boolean;
  suppressed?: string | null;
}

/**
 * Inserts one inbox row per (device, campaign). When the row already exists (an earlier quiet-hours or cap skip) and
 * the push is now really delivered, the row is upgraded to `pushed` and moved to the top as unread.
 */
export function addInbox(
  deps: Pick<Deps, "db" | "clock">,
  i: InboxInsert,
): { id: string; token: string; created: boolean } {
  const now = deps.clock.now();
  const { sqlite } = deps.db;
  const id = newId(now);
  const token = randomBytes(12).toString("hex");
  const res = sqlite
    .prepare(
      `INSERT OR IGNORE INTO push_inbox (id, device_id, campaign_id, tier, title, body, image, path, story_short_id,
         open_token, pushed, suppressed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      i.deviceId,
      i.campaignId,
      i.tier,
      i.title,
      i.body,
      i.image ?? null,
      i.path ?? null,
      i.shortId ?? null,
      token,
      i.pushed ? 1 : 0,
      i.suppressed ?? null,
      nowIso(now),
    );
  if (res.changes > 0) {
    trimInbox(deps, i.deviceId);
    return { id, token, created: true };
  }
  const ex = sqlite
    .prepare("SELECT id, open_token, pushed FROM push_inbox WHERE device_id = ? AND campaign_id IS ?")
    .get(i.deviceId, i.campaignId) as { id: string; open_token: string; pushed: number } | undefined;
  if (!ex) return { id, token, created: false };
  if (i.pushed && ex.pushed === 0)
    sqlite
      .prepare(
        "UPDATE push_inbox SET pushed = 1, suppressed = NULL, read_at = NULL, created_at = ? WHERE id = ?",
      )
      .run(nowIso(now), ex.id);
  return { id: ex.id, token: ex.open_token, created: false };
}

function trimInbox(deps: Pick<Deps, "db">, deviceId: string): void {
  deps.db.sqlite
    .prepare(
      `DELETE FROM push_inbox WHERE device_id = ? AND id NOT IN
         (SELECT id FROM push_inbox WHERE device_id = ? ORDER BY created_at DESC, id DESC LIMIT ?)`,
    )
    .run(deviceId, deviceId, INBOX_MAX_PER_DEVICE);
}

export function unreadCount(deps: Pick<Deps, "db">, deviceId: string): number {
  return (
    deps.db.sqlite
      .prepare("SELECT COUNT(*) AS n FROM push_inbox WHERE device_id = ? AND read_at IS NULL")
      .get(deviceId) as { n: number }
  ).n;
}

export function listInbox(
  deps: Pick<Deps, "db">,
  deviceId: string,
  o: { limit?: number; before?: string } = {},
): { items: InboxItem[]; unread: number; nextCursor: string | null } {
  const limit = Math.min(100, Math.max(1, o.limit ?? 30));
  // cursor = "<created_at>~<id>" of the last row of the previous page
  const [cAt, cId] = (o.before ?? "").split("~");
  const rows = deps.db.sqlite
    .prepare(
      `SELECT id, tier, title, body, image, path, story_short_id, created_at, read_at, pushed, suppressed
       FROM push_inbox WHERE device_id = ? ${cAt && cId ? "AND (created_at < ? OR (created_at = ? AND id < ?))" : ""}
       ORDER BY created_at DESC, id DESC LIMIT ?`,
    )
    .all(...(cAt && cId ? [deviceId, cAt, cAt, cId, limit + 1] : [deviceId, limit + 1])) as InboxRow[];
  const more = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    items: page.map(toItem),
    unread: unreadCount(deps, deviceId),
    nextCursor: more && last ? `${last.created_at}~${last.id}` : null,
  };
}

/** Marks one item (or all when `id` is null) as read; returns the new unread count. */
export function markRead(deps: Pick<Deps, "db" | "clock">, deviceId: string, id: string | null): number {
  const at = nowIso(deps.clock.now());
  if (id)
    deps.db.sqlite
      .prepare(
        "UPDATE push_inbox SET read_at = COALESCE(read_at, ?), opened_at = COALESCE(opened_at, ?) WHERE device_id = ? AND id = ?",
      )
      .run(at, at, deviceId, id);
  else
    deps.db.sqlite
      .prepare("UPDATE push_inbox SET read_at = ? WHERE device_id = ? AND read_at IS NULL")
      .run(at, deviceId);
  return unreadCount(deps, deviceId);
}

export function deleteInbox(deps: Pick<Deps, "db">, deviceId: string, id: string | null): number {
  if (id) deps.db.sqlite.prepare("DELETE FROM push_inbox WHERE device_id = ? AND id = ?").run(deviceId, id);
  else deps.db.sqlite.prepare("DELETE FROM push_inbox WHERE device_id = ?").run(deviceId);
  return unreadCount(deps, deviceId);
}

/** Open beacon from a tapped notification (mobile and web): the unguessable token sets opened/read once. */
export function recordOpen(deps: Pick<Deps, "db" | "clock">, token: string): boolean {
  const at = nowIso(deps.clock.now());
  const res = deps.db.sqlite
    .prepare(
      "UPDATE push_inbox SET opened_at = COALESCE(opened_at, ?), read_at = COALESCE(read_at, ?) WHERE open_token = ?",
    )
    .run(at, at, token);
  return res.changes > 0;
}
