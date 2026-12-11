import { createHash } from "node:crypto";
import type { LikeState } from "@ada/shared";
import type { AdaDb } from "../../db";

const DEV_SALT = "ada-dev-like-salt-not-for-production";
/** At most this many new likes per voter per hour (anti-abuse; the HTTP layer adds a per-IP limit). */
export const LIKES_PER_HOUR = 60;

/** Voter identity = salted hash of the device token, else of IP + user agent. Nothing readable is stored. */
export function voterHash(req: { headers: Record<string, unknown>; ip: string }): string {
  const auth = String(req.headers.authorization ?? "");
  const id = auth.startsWith("Bearer ")
    ? `t:${auth.slice(7).trim()}`
    : `i:${req.ip}|${String(req.headers["user-agent"] ?? "")}`;
  return createHash("sha256")
    .update(`${process.env.ADA_ANALYTICS_SECRET ?? DEV_SALT}|like|${id}`)
    .digest("hex")
    .slice(0, 40);
}

export function subjectExists(
  sqlite: AdaDb["sqlite"],
  subject: "story" | "article",
  shortId: string,
): boolean {
  const table = subject === "story" ? "stories" : "articles";
  return !!sqlite.prepare(`SELECT 1 FROM ${table} WHERE short_id = ? AND state = 'visible'`).get(shortId);
}

export function likeState(sqlite: AdaDb["sqlite"], subject: string, id: string, voter: string): LikeState {
  const count = (
    sqlite
      .prepare("SELECT COUNT(*) AS n FROM likes WHERE subject = ? AND subject_id = ?")
      .get(subject, id) as {
      n: number;
    }
  ).n;
  const liked = !!sqlite
    .prepare("SELECT 1 FROM likes WHERE subject = ? AND subject_id = ? AND voter = ?")
    .get(subject, id, voter);
  return { count, liked };
}

export function setLike(
  sqlite: AdaDb["sqlite"],
  subject: string,
  id: string,
  voter: string,
  on: boolean,
  now: number,
): LikeState | "rate_limited" {
  if (on) {
    const recent = (
      sqlite
        .prepare("SELECT COUNT(*) AS n FROM likes WHERE voter = ? AND created_at >= ?")
        .get(voter, new Date(now - 3_600_000).toISOString()) as { n: number }
    ).n;
    if (recent >= LIKES_PER_HOUR) return "rate_limited";
    sqlite
      .prepare("INSERT OR IGNORE INTO likes (subject, subject_id, voter, created_at) VALUES (?, ?, ?, ?)")
      .run(subject, id, voter, new Date(now).toISOString());
  } else {
    sqlite
      .prepare("DELETE FROM likes WHERE subject = ? AND subject_id = ? AND voter = ?")
      .run(subject, id, voter);
  }
  return likeState(sqlite, subject, id, voter);
}
