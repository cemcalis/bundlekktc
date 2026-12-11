import { ApiError } from "@ada/shared";
import { describe, expect, it } from "vitest";
import { articleRevalidate, REVALIDATE } from "@/lib/api/cache";
import { classifyApiError } from "@/lib/api/errors";
import { shouldRetry } from "@/lib/api/retry";
import { displayDomain, formatClock, formatRelative } from "@/lib/format";
import { isTabActive } from "@/lib/nav";
import { pageWindow } from "@/lib/pagination";

const NOW = Date.parse("2026-11-26T12:00:00Z");

describe("formatRelative", () => {
  it("uses the Turkish helper for tr", () => {
    expect(formatRelative("2026-11-26T11:58:00Z", "tr", NOW)).toBe("2 dk");
    expect(formatRelative("2026-11-26T09:00:00Z", "tr", NOW)).toBe("3 sa");
    expect(formatRelative("2026-11-26T11:59:50Z", "tr", NOW)).toBe("az önce");
  });
  it("uses Intl for other locales", () => {
    expect(formatRelative("2026-11-26T11:58:00Z", "en", NOW)).toMatch(/2/);
    expect(formatRelative("2026-11-10T11:58:00Z", "en", NOW)).toMatch(/2026/);
  });
  it("empty on garbage", () => {
    expect(formatRelative("nope", "tr", NOW)).toBe("");
  });
});

describe("format helpers", () => {
  it("clock in the KKTC zone (UTC+2 in winter)", () => {
    expect(formatClock("2026-11-26T12:00:00Z", "tr")).toBe("14:00");
  });
  it("strips www", () => {
    expect(displayDomain("https://www.example.com/a?b=1")).toBe("example.com");
    expect(displayDomain("not a url")).toBe("not a url");
  });
});

describe("pagination window", () => {
  it("collapses with gaps", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(5, 10)).toEqual([1, "gap", 4, 5, 6, "gap", 10]);
    expect(pageWindow(1, 10)).toEqual([1, 2, "gap", 10]);
    expect(pageWindow(10, 10)).toEqual([1, "gap", 9, 10]);
  });
});

describe("tab matching", () => {
  it("matches by prefix and exact", () => {
    expect(isTabActive("/gundem/x-abc12345", { href: "/gundem" })).toBe(true);
    expect(isTabActive("/gundemx", { href: "/gundem" })).toBe(false);
    expect(isTabActive("/gundem", { href: "/", exact: true })).toBe(false);
    expect(isTabActive("/", { href: "/", exact: true })).toBe(true);
    expect(isTabActive("/haber/a", { href: "/gundem", match: ["/haber"] })).toBe(true);
  });
});

describe("api errors and caching", () => {
  const err = (status: number, code: ApiError["code"]) => new ApiError({ status, code, message: "m" });
  it("classifies", () => {
    expect(classifyApiError(err(404, "not_found"))).toBe("not_found");
    expect(classifyApiError(err(410, "gone"))).toBe("gone");
    expect(classifyApiError(err(0, "network_error"))).toBe("down");
    expect(classifyApiError(err(503, "upstream_unavailable"))).toBe("down");
    expect(classifyApiError(err(429, "rate_limited"))).toBe("rate_limited");
    expect(classifyApiError(err(200, "invalid_response"))).toBe("invalid");
    expect(classifyApiError(new Error("x"))).toBe("other");
  });
  it("retries only transient failures, at most twice", () => {
    expect(shouldRetry(0, err(0, "network_error"))).toBe(true);
    expect(shouldRetry(0, err(500, "internal_error"))).toBe(true);
    expect(shouldRetry(0, err(404, "not_found"))).toBe(false);
    expect(shouldRetry(2, err(500, "internal_error"))).toBe(false);
  });
  it("older articles revalidate hourly", () => {
    expect(articleRevalidate("2026-11-25T00:00:00Z", NOW)).toBe(REVALIDATE.article);
    expect(articleRevalidate("2026-11-01T00:00:00Z", NOW)).toBe(REVALIDATE.articleOld);
  });
});
