import { type NextRequest, NextResponse } from "next/server";
import {
  CSRF_HEADER,
  createAttemptLimiter,
  csrfFor,
  newSession,
  readAdminConfig,
  SESSION_COOKIE,
  safeEqual,
  sameOrigin,
  sessionCookieOptions,
  signSession,
  verifyCsrf,
  verifySession,
} from "@/lib/admin/session";

export const dynamic = "force-dynamic";

const limiter = createAttemptLimiter();
const NO_STORE = { "Cache-Control": "no-store" };
const err = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status, headers: NO_STORE });

const clientKey = (req: NextRequest) =>
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";

/** POST { token } -> constant-time compare with ADA_ADMIN_TOKEN, then set the signed httpOnly cookie. */
export async function POST(req: NextRequest) {
  const cfg = readAdminConfig();
  if (!cfg.enabled) return err(503, "admin_disabled", "Yönetim paneli kapalı");
  if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) {
    return err(403, "bad_origin", "Geçersiz kaynak");
  }
  const key = clientKey(req);
  if (!limiter.take(key)) return err(429, "rate_limited", "Çok fazla deneme, daha sonra tekrar deneyin");
  let token = "";
  try {
    const b = (await req.json()) as { token?: unknown };
    token = typeof b.token === "string" ? b.token : "";
  } catch {
    return err(400, "bad_request", "Geçersiz istek");
  }
  if (!token || !safeEqual(token, cfg.token)) return err(401, "invalid_token", "Anahtar hatalı");
  limiter.reset(key);
  const session = newSession();
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE });
  res.cookies.set(SESSION_COOKIE, signSession(session, cfg.secret), sessionCookieOptions());
  return res;
}

/** DELETE -> clear the cookie (CSRF header required). */
export async function DELETE(req: NextRequest) {
  const cfg = readAdminConfig();
  if (!cfg.enabled) return err(503, "admin_disabled", "Yönetim paneli kapalı");
  const session = verifySession(req.cookies.get(SESSION_COOKIE)?.value, cfg.secret);
  if (!session || !verifyCsrf(req.headers.get(CSRF_HEADER), session.sid, cfg.secret)) {
    return err(403, "csrf", "CSRF doğrulaması başarısız");
  }
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE });
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  return res;
}

/** GET -> the CSRF token for the current session (for clients that cannot read the page props). */
export async function GET(req: NextRequest) {
  const cfg = readAdminConfig();
  const session = cfg.enabled ? verifySession(req.cookies.get(SESSION_COOKIE)?.value, cfg.secret) : null;
  if (!session) return err(401, "unauthorized", "Oturum gerekli");
  return NextResponse.json({ ok: true, csrf: csrfFor(session.sid, cfg.secret) }, { headers: NO_STORE });
}
