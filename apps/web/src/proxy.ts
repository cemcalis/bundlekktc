import { NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { adminProxy, isAdminPath } from "./lib/admin/proxy";
import { goneTarget, isGone } from "./lib/gone";

const intl = createMiddleware(routing);

// Next 16 renamed `middleware` to `proxy`.
export async function proxy(request: NextRequest): Promise<NextResponse> {
  // /admin lives outside [locale]: own session guard, no i18n rewrite (web-admin).
  if (isAdminPath(request.nextUrl.pathname)) return adminProxy(request);
  // Never redirect by Accept-Language: it only drives the dismissible LanguageHint (a KKTC reader with an
  // English phone must not be moved off the Turkish page). Only the NEXT_LOCALE cookie (an explicit past choice) applies.
  const headers = new Headers(request.headers);
  headers.delete("accept-language");
  const res = intl(new NextRequest(request, { headers })) as NextResponse;
  // Hidden / taken-down articles and stories answer HTTP 410 (the page renders the "removed" body).
  const target = goneTarget(request.nextUrl.pathname);
  if (
    target &&
    res.status < 300 &&
    (await isGone(target, (process.env.ADA_API_URL ?? "http://127.0.0.1:4000").replace(/\/+$/, "")))
  ) {
    const dest = res.headers.get("x-middleware-rewrite");
    return NextResponse.rewrite(dest ? new URL(dest) : request.nextUrl, {
      status: 410,
      headers: res.headers,
    });
  }
  return res;
}

export const config = {
  // Skip API proxy routes, Next internals and files with an extension.
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
