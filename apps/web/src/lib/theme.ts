import { AUTO_DARK_FROM, AUTO_DARK_TO, autoIsDark, colors } from "@ada/tokens";

export { AUTO_DARK_FROM, AUTO_DARK_TO, autoIsDark };

/**
 * Theme modes (BRIEF §17). `system` = no explicit choice: the OS preference applies via CSS.
 * `auto` = by local time of day: dark from 19:00 to 07:00 (the page script resolves it, the server cannot know the hour).
 */
export const THEME_MODES = ["system", "light", "dark", "auto"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];
export type ResolvedTheme = "light" | "dark";

export const THEME_COOKIE = "ada-theme";
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Parse a raw cookie value. Anything unknown means "system". */
export function parseThemeMode(value: string | null | undefined): ThemeMode {
  return value === "light" || value === "dark" || value === "auto" ? value : "system";
}

/** The scheme a mode resolves to right now (`system` needs the OS preference, `auto` the local hour). */
export function resolveTheme(mode: ThemeMode, prefersDark: boolean, hour: number): ResolvedTheme {
  if (mode === "light" || mode === "dark") return mode;
  return (mode === "auto" ? autoIsDark(hour) : prefersDark) ? "dark" : "light";
}

/** Read the theme cookie from a raw `Cookie` / `document.cookie` string. */
export function themeFromCookieHeader(header: string | null | undefined): ThemeMode {
  if (!header) return "system";
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === THEME_COOKIE) {
      return parseThemeMode(decodeURIComponent(part.slice(eq + 1).trim()));
    }
  }
  return "system";
}

/** Value of the `data-theme` attribute for SSR: only explicit choices set it (`auto` is resolved by the page script). */
export function dataThemeFor(mode: ThemeMode): ResolvedTheme | undefined {
  return mode === "light" || mode === "dark" ? mode : undefined;
}

/** `color-scheme` meta / viewport value. */
export function colorSchemeFor(mode: ThemeMode): "light dark" | "light" | "dark" {
  return mode === "light" || mode === "dark" ? mode : "light dark";
}

/** Next.js viewport `themeColor`: one colour for an explicit mode, the OS pair otherwise (the script collapses it for `auto`). */
export function themeColorFor(mode: ThemeMode) {
  return mode === "light" || mode === "dark"
    ? themeColors[mode]
    : [
        { media: "(prefers-color-scheme: light)", color: themeColors.light },
        { media: "(prefers-color-scheme: dark)", color: themeColors.dark },
      ];
}

export function serializeThemeCookie(mode: ThemeMode): string {
  const base = `${THEME_COOKIE}=${mode}; Path=/; Max-Age=${THEME_COOKIE_MAX_AGE}; SameSite=Lax`;
  return base;
}

export const themeColors = { light: colors.light.bg, dark: colors.dark.bg } as const;

/**
 * Inline pre-paint script. Runs before first paint: syncs `data-theme` from the cookie (so a
 * CDN-cached HTML shell never flashes the wrong theme), resolves `auto` from the local hour, and keeps
 * `color-scheme` / `theme-color` metas right. In `auto` it re-checks every minute (the cookie is re-read, so a
 * later switch to another mode wins). Static string: safe for `dangerouslySetInnerHTML`.
 */
export const themeInitScript = `(function(){try{
var C=${JSON.stringify(themeColors)},d=document.documentElement;
function run(){
var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=([^;]*)/);var v=m?decodeURIComponent(m[1]):"system";
if(v!=="light"&&v!=="dark"&&v!=="auto")v="system";
var h=new Date().getHours();
var dark=v==="dark"||(v==="auto"&&(h>=${AUTO_DARK_FROM}||h<${AUTO_DARK_TO}))||(v==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);
if(v==="system")d.removeAttribute("data-theme");else d.setAttribute("data-theme",dark?"dark":"light");
var cs=document.querySelector('meta[name="color-scheme"]');if(cs)cs.setAttribute("content",v==="system"?"light dark":dark?"dark":"light");
document.querySelectorAll('meta[name="theme-color"]').forEach(function(t){if(v!=="system"){t.setAttribute("content",C[dark?"dark":"light"]);t.removeAttribute("media")}});
d.style.colorScheme=dark?"dark":"light";
return v}
if(run()==="auto"&&!window.__adaThemeTimer)window.__adaThemeTimer=setInterval(run,60000);
}catch(e){}})();`;
