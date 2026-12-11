import type { NextRequest } from "next/server";
import { forwardToAdminApi, isSafeAdminPath } from "@/lib/admin/api";
import {
  CSRF_HEADER,
  readAdminConfig,
  SESSION_COOKIE,
  sameOrigin,
  verifyCsrf,
  verifySession,
} from "@/lib/admin/session";

export const dynamic = "force-dynamic";

const err = (status: number, code: string, message: string) =>
  Response.json({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Authenticated pass-through to `/v1/admin/*`. The browser only ever sees its own signed cookie; the
 * bearer `ADA_ADMIN_TOKEN` is attached here, server side. Every non-GET needs the CSRF header.
 */
async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }): Promise<Response> {
  const cfg = readAdminConfig();
  if (!cfg.enabled) return err(503, "admin_disabled", "Yönetim paneli kapalı");
  const session = verifySession(req.cookies.get(SESSION_COOKIE)?.value, cfg.secret);
  if (!session) return err(401, "unauthorized", "Oturum gerekli");
  const mutating = req.method !== "GET" && req.method !== "HEAD";
  if (mutating) {
    if (!sameOrigin(req.headers.get("origin"), req.headers.get("host"))) {
      return err(403, "bad_origin", "Geçersiz kaynak");
    }
    if (!verifyCsrf(req.headers.get(CSRF_HEADER), session.sid, cfg.secret)) {
      return err(403, "csrf", "CSRF doğrulaması başarısız");
    }
  }
  const { path } = await ctx.params;
  if (!isSafeAdminPath(path)) return err(400, "bad_path", "Geçersiz yol");
  const body = mutating ? await req.text() : undefined;
  const upstream = await forwardToAdminApi(cfg.token, path, req.nextUrl.search, {
    method: req.method,
    body: body ? body : undefined,
    contentType: req.headers.get("content-type"),
  });
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
