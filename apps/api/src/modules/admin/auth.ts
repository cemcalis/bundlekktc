import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { AppError, errors } from "../../lib/errors";
import { rateLimits } from "../../lib/rate-limit";

/** Strict budget for admin calls (per IP). Failed-token attempts also burn the shared bucket. */
export const adminRateLimit = { max: 120, timeWindow: "1 minute" } as const;
export const adminAuthFailLimit = rateLimits.auth;

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Constant-time compare of two secrets (hashes first so the length never leaks). */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

export type AdminAuthResult = { ok: true; actor: string } | { ok: false; status: 401 | 503; message: string };

/** Pure check used by requireAdmin and by modules that mount their own admin route (services). */
export function checkAdminAuth(
  config: { ADA_ADMIN_TOKEN?: string | undefined },
  authorization: string | undefined,
): AdminAuthResult {
  const token = config.ADA_ADMIN_TOKEN;
  if (!token) return { ok: false, status: 401, message: "Admin is disabled" };
  const m = /^Bearer\s+(.+)$/i.exec(authorization ?? "");
  if (!m?.[1] || !safeEqual(m[1].trim(), token)) {
    return { ok: false, status: 401, message: "Invalid admin token" };
  }
  return { ok: true, actor: "admin" };
}

declare module "fastify" {
  interface FastifyRequest {
    adminActor?: string;
  }
}

const fails = new Map<string, { n: number; resetAt: number }>();
const FAIL_MAX = adminAuthFailLimit.max;
const FAIL_WINDOW_MS = 5 * 60_000;

/** Test hook: forget failed-attempt counters. */
export function resetAdminAuthLimiter(): void {
  fails.clear();
}

/** Fastify preHandler: bearer ADA_ADMIN_TOKEN, 401 when missing/wrong or when the token is unset. */
export async function requireAdmin(req: FastifyRequest, reply: FastifyReply): Promise<void> {
  reply.header("cache-control", "no-store");
  const now = Date.now();
  const ip = req.ip;
  const f = fails.get(ip);
  if (f && f.resetAt <= now) fails.delete(ip);
  const cur = fails.get(ip);
  if (cur && cur.n >= FAIL_MAX) {
    throw errors.rateLimited("Too many failed admin attempts", Math.ceil((cur.resetAt - now) / 1000));
  }
  const r = checkAdminAuth(req.server.config, req.headers.authorization);
  if (!r.ok) {
    const e = fails.get(ip) ?? { n: 0, resetAt: now + FAIL_WINDOW_MS };
    e.n++;
    fails.set(ip, e);
    reply.header("www-authenticate", 'Bearer realm="admin"');
    throw new AppError("unauthorized", r.message);
  }
  fails.delete(ip);
  req.adminActor = r.actor;
}

export const actorOf = (req: FastifyRequest): string => req.adminActor ?? "admin";
