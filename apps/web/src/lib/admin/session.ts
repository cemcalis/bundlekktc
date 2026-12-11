import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Admin session primitives (ARCHITECTURE section 11). Stateless: the cookie carries `{ sid, iat, exp }`
 * signed with HMAC-SHA256 (`ADA_SESSION_SECRET`). The CSRF token is HMAC(sid) and must be echoed in the
 * `x-ada-csrf` header on every mutating call. No browser-visible secret is ever the admin token.
 */
export const SESSION_COOKIE = "ada-admin";
export { CSRF_HEADER } from "./csrf-header";
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
/** Re-issue (slide) the cookie when it is older than this. */
export const SLIDE_AFTER_MS = 5 * 60 * 1000;

export interface AdminSession {
  sid: string;
  iat: number;
  exp: number;
}

export interface AdminConfig {
  enabled: boolean;
  token: string;
  secret: string;
  /** Names of the unset/invalid env vars (for the disabled screen). */
  missing: string[];
}

export function readAdminConfig(env: Record<string, string | undefined> = process.env): AdminConfig {
  const token = env.ADA_ADMIN_TOKEN ?? "";
  const secret = env.ADA_SESSION_SECRET ?? "";
  const missing: string[] = [];
  if (!token) missing.push("ADA_ADMIN_TOKEN");
  if (secret.length < 32) missing.push("ADA_SESSION_SECRET");
  return { enabled: missing.length === 0, token, secret, missing };
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** Constant-time string comparison (hashes first so lengths never leak). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

function mac(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

export function newSession(now = Date.now(), sid?: string): AdminSession {
  return { sid: sid ?? randomBytes(18).toString("base64url"), iat: now, exp: now + SESSION_TTL_MS };
}

export function signSession(s: AdminSession, secret: string): string {
  const body = b64u(JSON.stringify(s));
  return `${body}.${mac(secret, `session:${body}`)}`;
}

export function verifySession(
  value: string | undefined | null,
  secret: string,
  now = Date.now(),
): AdminSession | null {
  if (!value || !secret) return null;
  const dot = value.indexOf(".");
  if (dot < 1) return null;
  const body = value.slice(0, dot);
  const sig = value.slice(dot + 1);
  if (!safeEqual(sig, mac(secret, `session:${body}`))) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<AdminSession>;
    if (typeof s.sid !== "string" || typeof s.iat !== "number" || typeof s.exp !== "number") return null;
    if (s.exp <= now) return null;
    return { sid: s.sid, iat: s.iat, exp: s.exp };
  } catch {
    return null;
  }
}

/** Sliding window: a session older than SLIDE_AFTER_MS is re-issued with a fresh 8 h expiry. */
export function slide(s: AdminSession, now = Date.now()): AdminSession | null {
  return now - s.iat > SLIDE_AFTER_MS ? newSession(now, s.sid) : null;
}

export function csrfFor(sid: string, secret: string): string {
  return mac(secret, `csrf:${sid}`);
}

export function verifyCsrf(header: string | null | undefined, sid: string, secret: string): boolean {
  return !!header && safeEqual(header, csrfFor(sid, secret));
}

export function sessionCookieOptions(secure = process.env.NODE_ENV === "production") {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure,
    path: "/admin",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  };
}

/** Same-origin check for mutations (defence in depth next to SameSite=Strict + CSRF header). */
export function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin) return true; // non-browser clients (curl) carry the CSRF header instead
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Naive in-memory brute-force limiter for the login endpoint (per key, sliding window). */
export function createAttemptLimiter(max = 8, windowMs = 15 * 60 * 1000) {
  const hits = new Map<string, number[]>();
  return {
    take(key: string, now = Date.now()): boolean {
      const fresh = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (fresh.length >= max) {
        hits.set(key, fresh);
        return false;
      }
      fresh.push(now);
      hits.set(key, fresh);
      if (hits.size > 5000)
        for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
      return true;
    },
    reset(key: string) {
      hits.delete(key);
    },
  };
}
