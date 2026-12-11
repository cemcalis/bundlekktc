import { createHmac, timingSafeEqual } from "node:crypto";
import type { SocialDeps } from "./types";

/** WhatsApp opt-in list. Own table (created lazily): only a user-initiated message opts a number in. */
export function ensureSubscriberTable(deps: SocialDeps): void {
  deps.db.sqlite.exec(`CREATE TABLE IF NOT EXISTS social_wa_subscribers (
    phone TEXT PRIMARY KEY,
    opted_in_at TEXT NOT NULL,
    opted_out_at TEXT,
    source TEXT NOT NULL DEFAULT 'inbound'
  )`);
}

export const normalizePhone = (raw: string): string | null => {
  const d = raw.replace(/[^\d]/g, "");
  return d.length >= 8 && d.length <= 15 ? d : null;
};

export const STOP_WORDS = [
  "stop",
  "dur",
  "durdur",
  "iptal",
  "cikis",
  "çıkış",
  "unsubscribe",
  "abonelikten cik",
  "abonelikten çık",
];
export const START_WORDS = ["basla", "başla", "start", "abone", "evet"];
const norm = (t: string) =>
  t
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/[.!]+$/g, "");

export function optIn(deps: SocialDeps, rawPhone: string, source = "inbound"): boolean {
  const phone = normalizePhone(rawPhone);
  if (!phone) return false;
  ensureSubscriberTable(deps);
  const now = new Date(deps.clock.now()).toISOString();
  deps.db.sqlite
    .prepare(
      `INSERT INTO social_wa_subscribers (phone, opted_in_at, opted_out_at, source) VALUES (?,?,NULL,?)
       ON CONFLICT(phone) DO UPDATE SET opted_in_at = excluded.opted_in_at, opted_out_at = NULL, source = excluded.source`,
    )
    .run(phone, now, source);
  return true;
}

export function optOut(deps: SocialDeps, rawPhone: string): boolean {
  const phone = normalizePhone(rawPhone);
  if (!phone) return false;
  ensureSubscriberTable(deps);
  const now = new Date(deps.clock.now()).toISOString();
  return (
    deps.db.sqlite
      .prepare("UPDATE social_wa_subscribers SET opted_out_at = ? WHERE phone = ? AND opted_out_at IS NULL")
      .run(now, phone).changes > 0
  );
}

export function activeSubscribers(deps: SocialDeps, limit = 250): string[] {
  ensureSubscriberTable(deps);
  return (
    deps.db.sqlite
      .prepare(
        "SELECT phone FROM social_wa_subscribers WHERE opted_out_at IS NULL ORDER BY opted_in_at LIMIT ?",
      )
      .all(limit) as { phone: string }[]
  ).map((r) => r.phone);
}

export const countSubscribers = (deps: SocialDeps): number => {
  ensureSubscriberTable(deps);
  return (
    deps.db.sqlite
      .prepare("SELECT count(*) AS n FROM social_wa_subscribers WHERE opted_out_at IS NULL")
      .get() as { n: number }
  ).n;
};

export type InboundAction = "stopped" | "started" | "ignored";
/** Handle an inbound WhatsApp text: STOP/DUR opts out at once, BAŞLA/START opts in. Returns the action taken. */
export function handleInbound(
  deps: SocialDeps,
  from: string,
  text: string,
): { action: InboundAction; reply: string | null } {
  const t = norm(text);
  if (STOP_WORDS.includes(t)) {
    optOut(deps, from);
    return {
      action: "stopped",
      reply:
        "Aboneliğiniz iptal edildi. Bir daha mesaj göndermeyeceğiz. Tekrar katılmak için BAŞLA yazabilirsiniz.",
    };
  }
  if (START_WORDS.includes(t)) {
    optIn(deps, from, "inbound");
    return {
      action: "started",
      reply: "Abone oldunuz. Günlük özet ve önemli gelişmeleri göndereceğiz. Durdurmak için DUR yazın.",
    };
  }
  return { action: "ignored", reply: null };
}

/** Constant-time check of Meta's X-Hub-Signature-256 (HMAC-SHA256 of the raw body keyed by the app secret). */
export function verifySignature(rawBody: string, header: string | undefined, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const got = header.slice(7);
  if (got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}
