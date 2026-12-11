import { describe, expect, it } from "vitest";
import {
  autoIsDark,
  colorSchemeFor,
  dataThemeFor,
  parseThemeMode,
  resolveTheme,
  serializeThemeCookie,
  THEME_COOKIE,
  themeColorFor,
  themeFromCookieHeader,
  themeInitScript,
} from "@/lib/theme";

describe("theme cookie", () => {
  it("parses only known modes, everything else is system", () => {
    expect(parseThemeMode("dark")).toBe("dark");
    expect(parseThemeMode("light")).toBe("light");
    expect(parseThemeMode("system")).toBe("system");
    expect(parseThemeMode("auto")).toBe("auto");
    expect(parseThemeMode("neon")).toBe("system");
    expect(parseThemeMode(undefined)).toBe("system");
    expect(parseThemeMode(null)).toBe("system");
  });
  it("reads the cookie from a header among others", () => {
    expect(themeFromCookieHeader(`a=1; ${THEME_COOKIE}=dark; b=2`)).toBe("dark");
    expect(themeFromCookieHeader(`${THEME_COOKIE}=light`)).toBe("light");
    expect(themeFromCookieHeader("x=1")).toBe("system");
    expect(themeFromCookieHeader("")).toBe("system");
    expect(themeFromCookieHeader(`${THEME_COOKIE}=%22dark%22`)).toBe("system");
  });
  it("emits data-theme only for explicit modes", () => {
    expect(dataThemeFor("dark")).toBe("dark");
    expect(dataThemeFor("light")).toBe("light");
    expect(dataThemeFor("system")).toBeUndefined();
    expect(dataThemeFor("auto")).toBeUndefined(); // resolved by the page script (needs the local hour)
  });
  it("auto is dark from 19:00 to 07:00", () => {
    expect([0, 6, 7, 12, 18, 19, 23].map(autoIsDark)).toEqual([true, true, false, false, false, true, true]);
    expect(resolveTheme("auto", false, 21)).toBe("dark");
    expect(resolveTheme("auto", true, 12)).toBe("light");
    expect(resolveTheme("system", true, 12)).toBe("dark");
    expect(resolveTheme("light", true, 23)).toBe("light");
  });
  it("viewport theme-color is a pair unless the mode is explicit", () => {
    expect(Array.isArray(themeColorFor("auto"))).toBe(true);
    expect(themeColorFor("dark")).toBe("#000000");
    expect(themeColorFor("light")).toBe("#FFFFFF");
  });
  it("maps color-scheme", () => {
    expect(colorSchemeFor("system")).toBe("light dark");
    expect(colorSchemeFor("dark")).toBe("dark");
  });
  it("serializes a year-long lax cookie", () => {
    const c = serializeThemeCookie("dark");
    expect(c).toContain("ada-theme=dark");
    expect(c).toContain("Path=/");
    expect(c).toContain("SameSite=Lax");
    expect(c).toContain(`Max-Age=${60 * 60 * 24 * 365}`);
  });
  it("inline script is valid JS and mentions the cookie name", () => {
    expect(() => new Function(themeInitScript)).not.toThrow();
    expect(themeInitScript).toContain(THEME_COOKIE);
  });
});
