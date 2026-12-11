import { shortId, ulid } from "../../lib/ids";
import type { SocialDeps } from "./types";

/** Channels a short link can be minted for. `card` = the link printed on rendered cards (neutral). */
export const LINK_CHANNELS = [
  "whatsapp",
  "instagram",
  "facebook",
  "x",
  "telegram",
  "web_push",
  "email",
  "card",
  "direct",
] as const;
export type LinkChannel = (typeof LINK_CHANNELS)[number];

export interface LinkSubject {
  kind: "story" | "article" | "category" | "digest" | "services" | "recap" | "home";
  id: string;
  /** Site path of the target (without origin), e.g. /haber/slug-abcd1234 */
  path: string;
  /** utm_campaign; default = subject kind. */
  campaign?: string;
}
export interface ShortLink {
  code: string;
  /** Public short URL (ADA_PUBLIC_URL + /l/code). */
  url: string;
  /** Final destination including UTM. */
  target: string;
}

export const publicBase = (deps: Pick<SocialDeps, "config">) =>
  deps.config.ADA_PUBLIC_URL.replace(/\/+$/, "");

export function utmFor(channel: LinkChannel, campaign: string, content: string): Record<string, string> {
  if (channel === "direct")
    return { utm_source: "share", utm_medium: "app", utm_campaign: campaign, utm_content: content };
  if (channel === "card")
    return { utm_source: "card", utm_medium: "social", utm_campaign: campaign, utm_content: content };
  if (channel === "web_push")
    return { utm_source: "push", utm_medium: "push", utm_campaign: campaign, utm_content: content };
  if (channel === "email")
    return { utm_source: "email", utm_medium: "email", utm_campaign: campaign, utm_content: content };
  return { utm_source: channel, utm_medium: "social", utm_campaign: campaign, utm_content: content };
}

export function withUtm(base: string, path: string, utm: Record<string, string>): string {
  const u = new URL(path, `${base}/`);
  for (const [k, v] of Object.entries(utm)) u.searchParams.set(k, v);
  return u.toString();
}

interface LinkRow {
  id: string;
  code: string;
  target_path: string;
  utm: string | null;
}

/** Idempotent: the same (subject, channel, campaign) always yields the same code. */
export function shortLinkFor(deps: SocialDeps, subject: LinkSubject, channel: LinkChannel): ShortLink {
  const sqlite = deps.db.sqlite;
  const campaign = subject.campaign ?? subject.kind;
  const utm = utmFor(channel, campaign, subject.id);
  const base = publicBase(deps);
  const existing = sqlite
    .prepare(
      `SELECT id, code, target_path, utm FROM short_links WHERE subject_kind = ? AND subject_id = ? AND channel = ?
       AND target_path = ? AND json_extract(utm, '$.utm_campaign') = ? LIMIT 1`,
    )
    .get(subject.kind, subject.id, channel, subject.path, campaign) as LinkRow | undefined;
  if (existing) {
    return {
      code: existing.code,
      url: `${base}/l/${existing.code}`,
      target: withUtm(base, subject.path, utm),
    };
  }
  const now = new Date(deps.clock.now()).toISOString();
  for (let i = 0; i < 6; i++) {
    const code = shortId(i < 4 ? 6 : 8);
    try {
      sqlite
        .prepare(
          `INSERT INTO short_links (id, code, target_path, subject_kind, subject_id, channel, utm, created_at)
           VALUES (?,?,?,?,?,?,?,?)`,
        )
        .run(ulid(), code, subject.path, subject.kind, subject.id, channel, JSON.stringify(utm), now);
      return { code, url: `${base}/l/${code}`, target: withUtm(base, subject.path, utm) };
    } catch (e) {
      if (!String((e as Error).message).includes("UNIQUE")) throw e;
    }
  }
  throw new Error("short link code space exhausted");
}

export type UaClass = "ios" | "android" | "desktop" | "bot" | "unknown";
/** Coarse class only; the User-Agent string itself is never stored. */
export function classifyUa(ua: string | undefined): UaClass {
  if (!ua) return "unknown";
  if (
    /bot|crawl|spider|facebookexternalhit|facebot|whatsapp|telegram|slurp|preview|curl|wget|python-requests|headless/i.test(
      ua,
    )
  )
    return "bot";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  if (/android/i.test(ua)) return "android";
  if (/windows|macintosh|linux|cros/i.test(ua)) return "desktop";
  return "unknown";
}

export interface Resolved {
  linkId: string;
  target: string;
  channel: string;
}

export function resolveCode(deps: SocialDeps, code: string): Resolved | null {
  if (!/^[0-9A-Za-z]{4,12}$/.test(code)) return null;
  const row = deps.db.sqlite
    .prepare("SELECT id, target_path, utm, channel, expires_at FROM short_links WHERE code = ?")
    .get(code) as
    | { id: string; target_path: string; utm: string | null; channel: string; expires_at: string | null }
    | undefined;
  if (!row) return null;
  if (row.expires_at && Date.parse(row.expires_at) < deps.clock.now()) return null;
  const utm = row.utm ? (JSON.parse(row.utm) as Record<string, string>) : {};
  return { linkId: row.id, target: withUtm(publicBase(deps), row.target_path, utm), channel: row.channel };
}

/** Record a click: no IP, no UA string, no cookies. Referrer reduced to its host. */
export function recordClick(
  deps: SocialDeps,
  r: Resolved,
  info: { userAgent?: string; referrer?: string },
): void {
  const at = deps.clock.now();
  let host: string | null = null;
  try {
    if (info.referrer) host = new URL(info.referrer).hostname.slice(0, 80);
  } catch {
    host = null;
  }
  deps.db.sqlite
    .prepare(
      `INSERT INTO link_clicks (id, short_link_id, clicked_at, day, channel, ua_class, referrer_host) VALUES (?,?,?,?,?,?,?)`,
    )
    .run(
      ulid(),
      r.linkId,
      new Date(at).toISOString(),
      new Date(at).toISOString().slice(0, 10),
      r.channel,
      classifyUa(info.userAgent),
      host,
    );
}

export interface ClickStat {
  day: string;
  channel: string;
  clicks: number;
  humanClicks: number;
}
/** Per day and channel click counts (bots separated): consumed by the analytics channel breakdown and admin. */
export function clickStats(deps: SocialDeps, from: string, to: string): ClickStat[] {
  return deps.db.sqlite
    .prepare(
      `SELECT day, channel, count(*) AS clicks, sum(CASE WHEN ua_class = 'bot' THEN 0 ELSE 1 END) AS humanClicks
       FROM link_clicks WHERE day >= ? AND day <= ? GROUP BY day, channel ORDER BY day, channel`,
    )
    .all(from, to) as ClickStat[];
}

/** Retention: raw click rows older than `days` (default 90) are deleted. */
export function pruneClicks(deps: SocialDeps, days = 90): number {
  const cutoff = new Date(deps.clock.now() - days * 86_400_000).toISOString().slice(0, 10);
  return deps.db.sqlite.prepare("DELETE FROM link_clicks WHERE day < ?").run(cutoff).changes;
}
