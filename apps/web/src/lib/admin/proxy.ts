import { type NextRequest, NextResponse } from "next/server";
import {
  readAdminConfig,
  SESSION_COOKIE,
  sessionCookieOptions,
  signSession,
  slide,
  verifySession,
} from "./session";

const NOINDEX = "noindex, nofollow, noarchive";

export const isAdminPath = (pathname: string) => pathname === "/admin" || pathname.startsWith("/admin/");

/** Paths reachable without a session: the login screen and the login/logout endpoint. */
export const isPublicAdminPath = (pathname: string) =>
  pathname === "/admin/login" || pathname === "/admin/api/session";

/**
 * `/admin/*` guard (called from src/proxy.ts before the i18n middleware: admin lives outside [locale]).
 * - never indexable (header on every response)
 * - no valid signed cookie -> pages redirect to /admin/login, API calls get 401 JSON
 * - valid cookie older than 5 min is re-issued (8 h sliding window)
 * - admin disabled (token/secret unset): pass through, the layouts render the "disabled" screen
 */
export function adminProxy(request: NextRequest, now = Date.now()): NextResponse {
  const { pathname } = request.nextUrl;
  const cfg = readAdminConfig();
  const finish = (res: NextResponse) => {
    res.headers.set("X-Robots-Tag", NOINDEX);
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  if (!cfg.enabled || isPublicAdminPath(pathname)) return finish(NextResponse.next());

  const session = verifySession(request.cookies.get(SESSION_COOKIE)?.value, cfg.secret, now);
  if (!session) {
    if (pathname.startsWith("/admin/api/")) {
      return finish(
        NextResponse.json({ error: { code: "unauthorized", message: "Oturum gerekli" } }, { status: 401 }),
      );
    }
    const url = request.nextUrl.clone();
    url.pathname = "/admin/login";
    url.search = pathname === "/admin" ? "" : `?next=${encodeURIComponent(pathname)}`;
    return finish(NextResponse.redirect(url));
  }
  const res = NextResponse.next();
  const fresh = slide(session, now);
  if (fresh) res.cookies.set(SESSION_COOKIE, signSession(fresh, cfg.secret), sessionCookieOptions());
  return finish(res);
}
