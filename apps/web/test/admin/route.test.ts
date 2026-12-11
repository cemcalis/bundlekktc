import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/admin/api/[...path]/route";
import { POST as login } from "@/app/admin/api/session/route";
import { isSafeAdminPath } from "@/lib/admin/api";
import { csrfFor, newSession, SESSION_COOKIE, signSession } from "@/lib/admin/session";

const SECRET = "r".repeat(40);
const TOKEN = "super-secret-admin-token";
const saved = { ...process.env };
const session = newSession();
const cookie = signSession(session, SECRET);
const csrf = csrfFor(session.sid, SECRET);
const ctx = (path: string[]) => ({ params: Promise.resolve({ path }) });
const mk = (method: string, url: string, headers: Record<string, string> = {}, body?: string) =>
  new NextRequest(`http://localhost:3000${url}`, {
    method,
    headers: { host: "localhost:3000", ...headers },
    ...(body ? { body } : {}),
  });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  process.env.ADA_ADMIN_TOKEN = TOKEN;
  process.env.ADA_SESSION_SECRET = SECRET;
  fetchMock = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  process.env = { ...saved };
});

describe("admin API pass-through", () => {
  it("needs a session", async () => {
    const res = await GET(mk("GET", "/admin/api/sources"), ctx(["sources"]));
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("forwards GET with the bearer token server-side only", async () => {
    const res = await GET(
      mk("GET", "/admin/api/sources?x=1", { cookie: `${SESSION_COOKIE}=${cookie}` }),
      ctx(["sources"]),
    );
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }];
    expect(url).toContain("/v1/admin/sources?x=1");
    expect(init.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(await res.text()).not.toContain(TOKEN);
  });
  it("rejects mutations without or with a wrong CSRF header", async () => {
    const h = { cookie: `${SESSION_COOKIE}=${cookie}` };
    expect((await POST(mk("POST", "/admin/api/sources", h, "{}"), ctx(["sources"]))).status).toBe(403);
    expect(
      (await POST(mk("POST", "/admin/api/sources", { ...h, "x-ada-csrf": "nope" }, "{}"), ctx(["sources"])))
        .status,
    ).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects a cross-origin mutation even with a valid CSRF header", async () => {
    const h = { cookie: `${SESSION_COOKIE}=${cookie}`, "x-ada-csrf": csrf, origin: "https://evil.test" };
    expect((await POST(mk("POST", "/admin/api/sources", h, "{}"), ctx(["sources"]))).status).toBe(403);
  });
  it("accepts a mutation with a valid cookie + CSRF + same origin", async () => {
    const h = {
      cookie: `${SESSION_COOKIE}=${cookie}`,
      "x-ada-csrf": csrf,
      origin: "http://localhost:3000",
      "content-type": "application/json",
    };
    const res = await POST(
      mk("POST", "/admin/api/sources/bulk/enable-ai", h, '{"dryRun":true}'),
      ctx(["sources", "bulk", "enable-ai"]),
    );
    expect(res.status).toBe(200);
    const [, init] = fetchMock.mock.calls[0] as [string, { method: string; body: string }];
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"dryRun":true}');
  });
  it("a CSRF token from another session is refused", async () => {
    const other = csrfFor("another-sid", SECRET);
    const h = { cookie: `${SESSION_COOKIE}=${cookie}`, "x-ada-csrf": other };
    expect((await POST(mk("POST", "/admin/api/alerts", h, "{}"), ctx(["alerts"]))).status).toBe(403);
  });
  it("returns 503 when the console is disabled", async () => {
    delete process.env.ADA_ADMIN_TOKEN;
    expect((await GET(mk("GET", "/admin/api/health"), ctx(["health"]))).status).toBe(503);
  });
  it("only proxies safe path segments", () => {
    expect(isSafeAdminPath(["sources", "a-b.c", "run"])).toBe(true);
    expect(isSafeAdminPath([])).toBe(false);
    expect(isSafeAdminPath([".."])).toBe(false);
    expect(isSafeAdminPath(["a/b"])).toBe(false);
    expect(isSafeAdminPath(["a%2fb"])).toBe(false);
  });
});

describe("login endpoint", () => {
  const post = (token: unknown, ip = "9.9.9.9") =>
    login(
      mk(
        "POST",
        "/admin/api/session",
        { "content-type": "application/json", "x-forwarded-for": ip },
        JSON.stringify({ token }),
      ),
    );
  it("sets a signed httpOnly strict cookie for the right token only", async () => {
    const bad = await post("wrong", "1.1.1.1");
    expect(bad.status).toBe(401);
    expect(bad.headers.get("set-cookie")).toBeNull();
    const ok = await post(TOKEN, "1.1.1.2");
    expect(ok.status).toBe(200);
    const set = ok.headers.get("set-cookie") ?? "";
    expect(set).toContain(`${SESSION_COOKIE}=`);
    expect(set.toLowerCase()).toContain("httponly");
    expect(set.toLowerCase()).toContain("samesite=strict");
    expect(set).not.toContain(TOKEN);
  });
  it("rate-limits repeated bad attempts", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 10; i++) codes.push((await post("bad", "2.2.2.2")).status);
    expect(codes.slice(0, 8).every((c) => c === 401)).toBe(true);
    expect(codes[9]).toBe(429);
  });
});
