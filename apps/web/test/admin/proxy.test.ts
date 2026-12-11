import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminProxy, isAdminPath, isPublicAdminPath } from "@/lib/admin/proxy";
import { newSession, SESSION_COOKIE, signSession } from "@/lib/admin/session";

const SECRET = "p".repeat(40);
const T0 = Date.now();
const req = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {},
  });

const saved = { ...process.env };
beforeEach(() => {
  process.env.ADA_ADMIN_TOKEN = "tok-123";
  process.env.ADA_SESSION_SECRET = SECRET;
});
afterEach(() => {
  process.env = { ...saved };
});

describe("admin proxy (middleware)", () => {
  it("recognises admin paths", () => {
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/sources")).toBe(true);
    expect(isAdminPath("/administrator")).toBe(false);
    expect(isPublicAdminPath("/admin/login")).toBe(true);
    expect(isPublicAdminPath("/admin/api/session")).toBe(true);
    expect(isPublicAdminPath("/admin/api/sources")).toBe(false);
  });
  it("redirects anonymous page requests to /admin/login and tags noindex", () => {
    const res = adminProxy(req("/admin/sources"), T0);
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location") ?? "").pathname).toBe("/admin/login");
    expect(new URL(res.headers.get("location") ?? "").searchParams.get("next")).toBe("/admin/sources");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
  });
  it("answers 401 JSON to anonymous API calls", async () => {
    const res = adminProxy(req("/admin/api/sources"), T0);
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe("unauthorized");
  });
  it("lets the login page and session endpoint through", () => {
    expect(adminProxy(req("/admin/login"), T0).status).toBe(200);
    expect(adminProxy(req("/admin/api/session"), T0).status).toBe(200);
  });
  it("rejects a forged or expired cookie", () => {
    const bad = signSession(newSession(T0), "x".repeat(40));
    expect(adminProxy(req("/admin", bad), T0).status).toBe(307);
    const old = signSession(newSession(T0 - 9 * 3600_000), SECRET);
    expect(adminProxy(req("/admin", old), T0).status).toBe(307);
  });
  it("passes a valid session and slides the cookie after 5 minutes", () => {
    const fresh = signSession(newSession(T0), SECRET);
    const ok = adminProxy(req("/admin/stories", fresh), T0 + 1000);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toBeNull();
    const aged = adminProxy(req("/admin/stories", fresh), T0 + 10 * 60_000);
    const set = aged.headers.get("set-cookie") ?? "";
    expect(set).toContain(`${SESSION_COOKIE}=`);
    expect(set.toLowerCase()).toContain("httponly");
    expect(set.toLowerCase()).toContain("samesite=strict");
    expect(set).toContain("Path=/admin");
  });
  it("passes through when the console is disabled (layouts render the disabled screen)", () => {
    delete process.env.ADA_ADMIN_TOKEN;
    expect(adminProxy(req("/admin/sources"), T0).status).toBe(200);
  });
});
