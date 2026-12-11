import { randomBytes } from "node:crypto";
import {
  articlePath,
  type Bookmark,
  type CategorySlug,
  type DeviceCreate,
  type DeviceCreated,
  type DeviceExport,
  DISTRICT_IDS,
  type Follow,
  type HistoryEntry,
  isCategorySlug,
  LIMITS,
  type Mute,
  type Prefs,
  PrefsSchema,
  type Profile,
  type PushTokenInput,
  RETENTION_DAYS,
  storyPath,
} from "@ada/shared";
import { newId, nowIso, sha256Hex } from "../../db/util";
import { errors } from "../../lib/errors";
import { dataOwnerId } from "../accounts/link";
import type { Deps } from "../content/types";

export type { Deps };

export interface DeviceRow {
  id: string;
  tokenHash: string;
  platform: "ios" | "android" | "web";
  locale: string;
  appVersion: string | null;
  prefs: Prefs;
  createdAt: string;
  lastSeenAt: string;
}

interface RawDevice {
  id: string;
  token_hash: string;
  platform: string;
  locale: string;
  app_version: string | null;
  prefs: string;
  created_at: string;
  last_seen_at: string;
}

const toRow = (r: RawDevice): DeviceRow => ({
  id: r.id,
  tokenHash: r.token_hash,
  platform: r.platform as DeviceRow["platform"],
  locale: r.locale,
  appVersion: r.app_version,
  prefs: PrefsSchema.parse(JSON.parse(r.prefs)),
  createdAt: r.created_at,
  lastSeenAt: r.last_seen_at,
});

/** `last_seen_at` is refreshed at most this often (retention only needs day precision; avoids a write per read). */
const TOUCH_INTERVAL_MS = 60 * 60_000;
const DAY_MS = 86_400_000;

const nowOf = (deps: Deps) => deps.clock.now();

// ---------------------------------------------------------------------------------------------------------
// devices
// ---------------------------------------------------------------------------------------------------------

/** 256 bits of entropy, base64url (43 chars). Shown once; only sha256(token) is stored. */
export function newDeviceToken(): string {
  return randomBytes(32).toString("base64url");
}

export function createDevice(deps: Deps, input: DeviceCreate): DeviceCreated {
  const token = newDeviceToken();
  const id = newId(nowOf(deps));
  const at = nowIso(nowOf(deps));
  const prefs = PrefsSchema.parse({ locale: input.locale });
  deps.db.sqlite
    .prepare(
      `INSERT INTO devices (id, token_hash, platform, locale, app_version, prefs, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      id,
      sha256Hex(token),
      input.platform,
      input.locale,
      input.appVersion ?? null,
      JSON.stringify(prefs),
      at,
      at,
    );
  return { deviceId: id, token, createdAt: at, prefs };
}

/** Accepts the raw token or the full `Authorization` header value ("Bearer <token>"). */
export function resolveDevice(deps: Deps, bearer: string | undefined): DeviceRow | null {
  if (!bearer) return null;
  const token = bearer.startsWith("Bearer ") ? bearer.slice(7).trim() : bearer.trim();
  if (token.length < 16 || token.length > 256) return null;
  const raw = deps.db.sqlite.prepare("SELECT * FROM devices WHERE token_hash = ?").get(sha256Hex(token)) as
    | RawDevice
    | undefined;
  if (!raw) return null;
  const row = toRow(raw);
  const now = nowOf(deps);
  if (now - Date.parse(row.lastSeenAt) > TOUCH_INTERVAL_MS) {
    const at = nowIso(now);
    deps.db.sqlite.prepare("UPDATE devices SET last_seen_at = ? WHERE id = ?").run(at, row.id);
    row.lastSeenAt = at;
  }
  return row;
}

/** Hard delete. FK cascade removes follows, mutes, bookmarks, history and push tokens; the log keeps no device link. */
export function deleteDevice(deps: Deps, id: string): void {
  const { sqlite } = deps.db;
  sqlite.transaction(() => {
    sqlite
      .prepare("UPDATE notification_log SET device_id = NULL, push_token_id = NULL WHERE device_id = ?")
      .run(id);
    sqlite.prepare("DELETE FROM devices WHERE id = ?").run(id);
  })();
}

// ---------------------------------------------------------------------------------------------------------
// profile + prefs
// ---------------------------------------------------------------------------------------------------------

const count = (deps: Deps, table: string, id: string): number =>
  (deps.db.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE device_id = ?`).get(id) as { n: number })
    .n;

export function listFollows(deps: Deps, id: string): Follow[] {
  return (
    deps.db.sqlite
      .prepare("SELECT kind, ref, created_at FROM follows WHERE device_id = ? ORDER BY created_at, kind, ref")
      .all(id) as { kind: Follow["kind"]; ref: string; created_at: string }[]
  ).map((r) => ({ kind: r.kind, ref: r.ref, createdAt: r.created_at }));
}

export function listMutes(deps: Deps, id: string): Mute[] {
  return (
    deps.db.sqlite
      .prepare("SELECT kind, ref, created_at FROM mutes WHERE device_id = ? ORDER BY created_at, kind, ref")
      .all(id) as { kind: Mute["kind"]; ref: string; created_at: string }[]
  ).map((r) => ({ kind: r.kind, ref: r.ref, createdAt: r.created_at }));
}

export function getProfile(deps: Deps, d: DeviceRow): Profile {
  const own = dataOwnerId(deps.db.sqlite, d.id, nowOf(deps));
  return {
    deviceId: d.id,
    createdAt: d.createdAt,
    lastSeenAt: d.lastSeenAt,
    prefs: d.prefs,
    follows: listFollows(deps, own),
    mutes: listMutes(deps, own),
    counts: {
      bookmarks: count(deps, "bookmarks", own),
      history: count(deps, "history", own),
      pushTokens: count(deps, "push_tokens", d.id),
    },
  };
}

export interface PrefsPatch extends Partial<Omit<Prefs, "push">> {
  push?: Partial<Omit<Prefs["push"], "quietHours">> & { quietHours?: Partial<Prefs["push"]["quietHours"]> };
}

/** Deep-merges the patch over the stored prefs and re-validates the whole object. */
export function patchPrefs(deps: Deps, d: DeviceRow, patch: PrefsPatch): Prefs {
  const { push: pushPatch, ...top } = patch;
  const merged = {
    ...d.prefs,
    ...top,
    push: {
      ...d.prefs.push,
      ...pushPatch,
      quietHours: { ...d.prefs.push.quietHours, ...pushPatch?.quietHours },
    },
  };
  const prefs = PrefsSchema.parse(merged);
  deps.db.sqlite
    .prepare("UPDATE devices SET prefs = ?, locale = ?, last_seen_at = ? WHERE id = ?")
    .run(JSON.stringify(prefs), prefs.locale, nowIso(nowOf(deps)), d.id);
  return prefs;
}

// ---------------------------------------------------------------------------------------------------------
// follows / mutes
// ---------------------------------------------------------------------------------------------------------

type FollowKind = Follow["kind"];

function assertRefExists(deps: Deps, kind: FollowKind, ref: string): void {
  const { sqlite } = deps.db;
  if (kind === "district") {
    if (!(DISTRICT_IDS as string[]).includes(ref)) throw errors.notFound(`Unknown district: ${ref}`);
  } else if (kind === "category") {
    if (!isCategorySlug(ref)) throw errors.notFound(`Unknown category: ${ref}`);
  } else if (kind === "author") {
    if (!sqlite.prepare("SELECT 1 FROM articles WHERE author_key = ? LIMIT 1").get(ref))
      throw errors.notFound(`Unknown author: ${ref}`);
  } else if (kind === "source") {
    if (!sqlite.prepare("SELECT 1 FROM sources WHERE id = ?").get(ref))
      throw errors.notFound(`Unknown source: ${ref}`);
  } else if (!sqlite.prepare("SELECT 1 FROM topics WHERE slug = ?").get(ref)) {
    throw errors.notFound(`Unknown topic: ${ref}`);
  }
}

export function addFollow(deps: Deps, id: string, kind: FollowKind, ref: string): Follow {
  assertRefExists(deps, kind, ref);
  const { sqlite } = deps.db;
  const existing = sqlite
    .prepare("SELECT created_at FROM follows WHERE device_id = ? AND kind = ? AND ref = ?")
    .get(id, kind, ref) as { created_at: string } | undefined;
  if (existing) return { kind, ref, createdAt: existing.created_at };
  if (count(deps, "follows", id) >= LIMITS.followsMax) throw errors.conflict("Follow limit reached");
  const at = nowIso(nowOf(deps));
  sqlite
    .prepare("INSERT INTO follows (device_id, kind, ref, created_at) VALUES (?, ?, ?, ?)")
    .run(id, kind, ref, at);
  return { kind, ref, createdAt: at };
}

export function removeFollow(deps: Deps, id: string, kind: string, ref: string): void {
  deps.db.sqlite
    .prepare("DELETE FROM follows WHERE device_id = ? AND kind = ? AND ref = ?")
    .run(id, kind, ref);
}

export function addMute(deps: Deps, id: string, kind: Mute["kind"], ref: string): Mute {
  assertRefExists(deps, kind, ref);
  const { sqlite } = deps.db;
  const existing = sqlite
    .prepare("SELECT created_at FROM mutes WHERE device_id = ? AND kind = ? AND ref = ?")
    .get(id, kind, ref) as { created_at: string } | undefined;
  if (existing) return { kind, ref, createdAt: existing.created_at };
  if (count(deps, "mutes", id) >= LIMITS.mutesMax) throw errors.conflict("Mute limit reached");
  const at = nowIso(nowOf(deps));
  sqlite
    .prepare("INSERT INTO mutes (device_id, kind, ref, created_at) VALUES (?, ?, ?, ?)")
    .run(id, kind, ref, at);
  return { kind, ref, createdAt: at };
}

export function removeMute(deps: Deps, id: string, kind: string, ref: string): void {
  deps.db.sqlite.prepare("DELETE FROM mutes WHERE device_id = ? AND kind = ? AND ref = ?").run(id, kind, ref);
}

// ---------------------------------------------------------------------------------------------------------
// bookmarks / history (cursor pages, newest first)
// ---------------------------------------------------------------------------------------------------------

export interface PageResult<T> {
  items: T[];
  nextCursor: string | null;
}

const enc = (parts: string[]) => Buffer.from(JSON.stringify(parts)).toString("base64url");
function dec(cursor: string | undefined, n: number): string[] | null {
  if (!cursor) return null;
  try {
    const v = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown;
    if (Array.isArray(v) && v.length === n && v.every((x) => typeof x === "string")) return v as string[];
  } catch {
    // fall through
  }
  throw errors.badRequest("Invalid cursor");
}

type Subject = "story" | "article";

interface SnapshotSrc {
  path: string;
  headline: string;
  excerpt: string;
  sourceName: string;
}

/** Resolves a visible story/article into the snippet snapshot a bookmark keeps (CONTENT-POLICY section 3). */
function snapshotFor(deps: Deps, subject: Subject, shortId: string): SnapshotSrc {
  const { sqlite } = deps.db;
  const clamp = (s: string) =>
    s.length > LIMITS.excerptDisplay ? `${s.slice(0, LIMITS.excerptDisplay - 1).trimEnd()}…` : s;
  if (subject === "story") {
    const s = sqlite
      .prepare(
        `SELECT s.slug, s.short_id, s.original_title, s.state, a.excerpt, src.name AS source_name
         FROM stories s
         LEFT JOIN articles a ON a.id = s.lead_article_id
         LEFT JOIN sources src ON src.id = a.source_id
         WHERE s.short_id = ?`,
      )
      .get(shortId) as
      | {
          slug: string;
          short_id: string;
          original_title: string;
          state: string;
          excerpt: string | null;
          source_name: string | null;
        }
      | undefined;
    if (!s) throw errors.notFound("Story not found");
    if (s.state !== "visible") throw errors.gone("Story is no longer available");
    return {
      path: storyPath(s.slug, s.short_id),
      headline: s.original_title,
      excerpt: clamp(s.excerpt ?? ""),
      sourceName: s.source_name ?? "",
    };
  }
  const a = sqlite
    .prepare(
      `SELECT a.slug, a.short_id, a.category, a.title, a.excerpt, a.state, src.name AS source_name
       FROM articles a JOIN sources src ON src.id = a.source_id WHERE a.short_id = ?`,
    )
    .get(shortId) as
    | {
        slug: string;
        short_id: string;
        category: string;
        title: string;
        excerpt: string;
        state: string;
        source_name: string;
      }
    | undefined;
  if (!a) throw errors.notFound("Article not found");
  if (a.state !== "visible") throw errors.gone("Article is no longer available");
  return {
    path: articlePath(a.category as CategorySlug, a.slug, a.short_id),
    headline: a.title,
    excerpt: clamp(a.excerpt),
    sourceName: a.source_name,
  };
}

interface BookmarkRaw {
  subject: Subject;
  short_id: string;
  snapshot: string;
  saved_at: string;
}
const toBookmark = (r: BookmarkRaw): Bookmark => {
  const s = JSON.parse(r.snapshot) as SnapshotSrc;
  return {
    subject: r.subject,
    shortId: r.short_id,
    path: s.path,
    headline: s.headline,
    excerpt: s.excerpt,
    sourceName: s.sourceName,
    savedAt: r.saved_at,
  };
};

export function addBookmark(deps: Deps, id: string, subject: Subject, shortId: string): Bookmark {
  const { sqlite } = deps.db;
  const existing = sqlite
    .prepare(
      "SELECT subject, short_id, snapshot, saved_at FROM bookmarks WHERE device_id = ? AND subject = ? AND short_id = ?",
    )
    .get(id, subject, shortId) as BookmarkRaw | undefined;
  if (existing) return toBookmark(existing);
  const snap = snapshotFor(deps, subject, shortId);
  if (count(deps, "bookmarks", id) >= LIMITS.bookmarksMax) throw errors.conflict("Bookmark limit reached");
  const at = nowIso(nowOf(deps));
  sqlite
    .prepare(
      "INSERT INTO bookmarks (device_id, subject, short_id, snapshot, saved_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(id, subject, shortId, JSON.stringify(snap), at);
  return toBookmark({ subject, short_id: shortId, snapshot: JSON.stringify(snap), saved_at: at });
}

export function removeBookmark(deps: Deps, id: string, subject: string, shortId: string): void {
  deps.db.sqlite
    .prepare("DELETE FROM bookmarks WHERE device_id = ? AND subject = ? AND short_id = ?")
    .run(id, subject, shortId);
}

export function listBookmarks(
  deps: Deps,
  id: string,
  q: { cursor?: string; limit: number },
): PageResult<Bookmark> {
  const c = dec(q.cursor, 3);
  const rows = deps.db.sqlite
    .prepare(
      `SELECT subject, short_id, snapshot, saved_at FROM bookmarks
       WHERE device_id = @id AND (@at IS NULL OR (saved_at, subject, short_id) < (@at, @sub, @sid))
       ORDER BY saved_at DESC, subject DESC, short_id DESC LIMIT @lim`,
    )
    .all({
      id,
      at: c?.[0] ?? null,
      sub: c?.[1] ?? null,
      sid: c?.[2] ?? null,
      lim: q.limit + 1,
    }) as BookmarkRaw[];
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    items: page.map(toBookmark),
    nextCursor: rows.length > q.limit && last ? enc([last.saved_at, last.subject, last.short_id]) : null,
  };
}

export function addHistory(deps: Deps, id: string, subject: Subject, shortId: string): void {
  const { sqlite } = deps.db;
  const at = nowIso(nowOf(deps));
  sqlite.transaction(() => {
    sqlite
      .prepare(
        `INSERT INTO history (device_id, subject, short_id, read_at) VALUES (?, ?, ?, ?)
         ON CONFLICT (device_id, subject, short_id) DO UPDATE SET read_at = excluded.read_at`,
      )
      .run(id, subject, shortId, at);
    sqlite
      .prepare(
        `DELETE FROM history WHERE device_id = @id AND (subject, short_id) NOT IN
           (SELECT subject, short_id FROM history WHERE device_id = @id ORDER BY read_at DESC, subject DESC, short_id DESC LIMIT @max)`,
      )
      .run({ id, max: LIMITS.historyMax });
  })();
}

export function clearHistory(deps: Deps, id: string): void {
  deps.db.sqlite.prepare("DELETE FROM history WHERE device_id = ?").run(id);
}

export function listHistory(
  deps: Deps,
  id: string,
  q: { cursor?: string; limit: number },
): PageResult<HistoryEntry> {
  const c = dec(q.cursor, 3);
  const rows = deps.db.sqlite
    .prepare(
      `SELECT subject, short_id, read_at FROM history
       WHERE device_id = @id AND (@at IS NULL OR (read_at, subject, short_id) < (@at, @sub, @sid))
       ORDER BY read_at DESC, subject DESC, short_id DESC LIMIT @lim`,
    )
    .all({ id, at: c?.[0] ?? null, sub: c?.[1] ?? null, sid: c?.[2] ?? null, lim: q.limit + 1 }) as {
    subject: Subject;
    short_id: string;
    read_at: string;
  }[];
  const page = rows.slice(0, q.limit);
  const last = page[page.length - 1];
  return {
    items: page.map((r) => ({ subject: r.subject, shortId: r.short_id, readAt: r.read_at })),
    nextCursor: rows.length > q.limit && last ? enc([last.read_at, last.subject, last.short_id]) : null,
  };
}

// ---------------------------------------------------------------------------------------------------------
// push token (one per device and kind; moving an install to a new profile re-homes the token)
// ---------------------------------------------------------------------------------------------------------

const EXPO_TOKEN_RE = /^(Expo|Exponent)PushToken\[[^\]\s]{6,}\]$/;

export function setPushToken(deps: Deps, id: string, input: PushTokenInput): void {
  if (input.kind === "expo" && !EXPO_TOKEN_RE.test(input.token))
    throw errors.validation("Not an Expo push token");
  const token = input.kind === "webpush" ? input.subscription.endpoint : input.token;
  const { sqlite } = deps.db;
  const at = nowIso(nowOf(deps));
  sqlite.transaction(() => {
    // The same install may re-register after a reinstall (new anonymous profile): the token follows the caller.
    sqlite.prepare("DELETE FROM push_tokens WHERE token = ? AND device_id <> ?").run(token, id);
    sqlite
      .prepare("DELETE FROM push_tokens WHERE device_id = ? AND kind = ? AND token <> ?")
      .run(id, input.kind, token);
    sqlite
      .prepare(
        `INSERT INTO push_tokens (id, device_id, kind, platform, token, subscription, failures, active, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 1, ?, ?)
         ON CONFLICT (token) DO UPDATE SET platform = excluded.platform, subscription = excluded.subscription,
           failures = 0, active = 1, last_seen_at = excluded.last_seen_at`,
      )
      .run(
        newId(nowOf(deps)),
        id,
        input.kind,
        input.platform,
        token,
        input.kind === "webpush" ? JSON.stringify(input.subscription) : null,
        at,
        at,
      );
  })();
}

export function removePushTokens(deps: Deps, id: string): void {
  deps.db.sqlite.prepare("DELETE FROM push_tokens WHERE device_id = ?").run(id);
}

// ---------------------------------------------------------------------------------------------------------
// export (KVKK / GDPR portability) - push tokens are redacted to a suffix
// ---------------------------------------------------------------------------------------------------------

export function exportDevice(deps: Deps, id: string): DeviceExport {
  const raw = deps.db.sqlite.prepare("SELECT * FROM devices WHERE id = ?").get(id) as RawDevice | undefined;
  if (!raw) throw errors.notFound("Device not found");
  const d = toRow(raw);
  const own = dataOwnerId(deps.db.sqlite, id, nowOf(deps));
  const bookmarks = (
    deps.db.sqlite
      .prepare(
        "SELECT subject, short_id, snapshot, saved_at FROM bookmarks WHERE device_id = ? ORDER BY saved_at DESC",
      )
      .all(own) as BookmarkRaw[]
  ).map(toBookmark);
  const history = (
    deps.db.sqlite
      .prepare("SELECT subject, short_id, read_at FROM history WHERE device_id = ? ORDER BY read_at DESC")
      .all(own) as { subject: Subject; short_id: string; read_at: string }[]
  ).map((r) => ({ subject: r.subject, shortId: r.short_id, readAt: r.read_at }));
  const pushTokens = (
    deps.db.sqlite
      .prepare(
        "SELECT kind, platform, token, created_at FROM push_tokens WHERE device_id = ? ORDER BY created_at",
      )
      .all(id) as { kind: string; platform: DeviceRow["platform"]; token: string; created_at: string }[]
  ).map((t) => ({
    kind: t.kind,
    platform: t.platform,
    createdAt: t.created_at,
    tokenSuffix: `…${t.token.replace(/\]$/, "").slice(-6)}`,
  }));
  return {
    schema: "ada.export.v1",
    exportedAt: nowIso(nowOf(deps)),
    device: {
      deviceId: d.id,
      platform: d.platform,
      createdAt: d.createdAt,
      lastSeenAt: d.lastSeenAt,
      appVersion: d.appVersion,
    },
    prefs: d.prefs,
    follows: listFollows(deps, own),
    mutes: listMutes(deps, own),
    bookmarks,
    history,
    pushTokens,
  };
}

// ---------------------------------------------------------------------------------------------------------
// retention (scheduler job)
// ---------------------------------------------------------------------------------------------------------

export interface RetentionReport {
  devicesDeleted: number;
  pushTokensDeleted: number;
}

export function runRetention(deps: Deps, now: Date): RetentionReport {
  const { sqlite } = deps.db;
  const devCut = nowIso(now.getTime() - RETENTION_DAYS.inactiveProfile * DAY_MS);
  const tokCut = nowIso(now.getTime() - RETENTION_DAYS.pushToken * DAY_MS);
  const stale = sqlite.prepare("SELECT id FROM devices WHERE last_seen_at < ?").all(devCut) as {
    id: string;
  }[];
  for (const d of stale) deleteDevice(deps, d.id);
  // A token lives on while it was refreshed (last_seen_at) or delivered to (last_ok_at) within 60 days.
  const tok = sqlite
    .prepare("DELETE FROM push_tokens WHERE last_seen_at < ? AND (last_ok_at IS NULL OR last_ok_at < ?)")
    .run(tokCut, tokCut);
  return { devicesDeleted: stale.length, pushTokensDeleted: tok.changes };
}
