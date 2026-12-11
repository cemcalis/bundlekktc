import { describe, expect, it } from "vitest";
import {
  createAttemptLimiter,
  csrfFor,
  newSession,
  readAdminConfig,
  SESSION_TTL_MS,
  safeEqual,
  sameOrigin,
  signSession,
  slide,
  verifyCsrf,
  verifySession,
} from "@/lib/admin/session";

const SECRET = "s".repeat(40);
const T0 = 1_800_000_000_000;

describe("admin session signing", () => {
  it("round-trips a signed session", () => {
    const s = newSession(T0);
    const v = verifySession(signSession(s, SECRET), SECRET, T0 + 1000);
    expect(v).toEqual(s);
  });
  it("rejects tampered payloads and wrong secrets", () => {
    const token = signSession(newSession(T0), SECRET);
    const [body, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ sid: "x", iat: T0, exp: T0 + 9e9 })).toString("base64url");
    expect(verifySession(`${forged}.${sig}`, SECRET, T0)).toBeNull();
    expect(verifySession(`${body}.${sig}x`, SECRET, T0)).toBeNull();
    expect(verifySession(token, "other".repeat(10), T0)).toBeNull();
    expect(verifySession("garbage", SECRET, T0)).toBeNull();
    expect(verifySession(undefined, SECRET, T0)).toBeNull();
    expect(verifySession(token, "", T0)).toBeNull();
  });
  it("expires after 8 hours", () => {
    const token = signSession(newSession(T0), SECRET);
    expect(verifySession(token, SECRET, T0 + SESSION_TTL_MS - 1)).not.toBeNull();
    expect(verifySession(token, SECRET, T0 + SESSION_TTL_MS)).toBeNull();
  });
  it("slides: re-issues after 5 minutes keeping the sid, never before", () => {
    const s = newSession(T0);
    expect(slide(s, T0 + 60_000)).toBeNull();
    const fresh = slide(s, T0 + 6 * 60_000);
    expect(fresh?.sid).toBe(s.sid);
    expect(fresh?.exp).toBe(T0 + 6 * 60_000 + SESSION_TTL_MS);
  });
});

describe("csrf token", () => {
  it("is bound to the session id and the secret", () => {
    const t = csrfFor("sid-1", SECRET);
    expect(verifyCsrf(t, "sid-1", SECRET)).toBe(true);
    expect(verifyCsrf(t, "sid-2", SECRET)).toBe(false);
    expect(verifyCsrf(t, "sid-1", "z".repeat(40))).toBe(false);
    expect(verifyCsrf("", "sid-1", SECRET)).toBe(false);
    expect(verifyCsrf(null, "sid-1", SECRET)).toBe(false);
  });
});

describe("helpers", () => {
  it("safeEqual compares in constant-time style and handles length differences", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    expect(safeEqual("", "")).toBe(true);
  });
  it("readAdminConfig disables the console when the token or a long secret is missing", () => {
    expect(readAdminConfig({}).enabled).toBe(false);
    expect(readAdminConfig({ ADA_ADMIN_TOKEN: "t" }).missing).toEqual(["ADA_SESSION_SECRET"]);
    expect(readAdminConfig({ ADA_ADMIN_TOKEN: "t", ADA_SESSION_SECRET: "short" }).enabled).toBe(false);
    expect(readAdminConfig({ ADA_ADMIN_TOKEN: "t", ADA_SESSION_SECRET: SECRET }).enabled).toBe(true);
  });
  it("sameOrigin accepts absent Origin and matching host only", () => {
    expect(sameOrigin(null, "a.test")).toBe(true);
    expect(sameOrigin("https://a.test", "a.test")).toBe(true);
    expect(sameOrigin("https://evil.test", "a.test")).toBe(false);
    expect(sameOrigin("not a url", "a.test")).toBe(false);
  });
  it("login limiter blocks after max attempts and recovers after the window", () => {
    const l = createAttemptLimiter(3, 1000);
    expect([l.take("ip", 0), l.take("ip", 1), l.take("ip", 2), l.take("ip", 3)]).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(l.take("other", 3)).toBe(true);
    expect(l.take("ip", 2000)).toBe(true);
    l.reset("ip");
    expect(l.take("ip", 2001)).toBe(true);
  });
});
