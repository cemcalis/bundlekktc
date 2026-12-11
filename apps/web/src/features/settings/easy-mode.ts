/**
 * "Kolay mod" (senior mode) for the web: pure helpers, no React, so the cookie format and the
 * contrast promises are unit-tested (test/easy-mode.test.ts). The same cookie is read by the static
 * pre-paint script (so a cached HTML shell never flashes the small text) and by the settings UI.
 *
 * Cookie `ada-easy` = `on:<scale>:<contrast>:<readAloud>`, e.g. `1:1.5:1:1`. No personal data.
 */
export const EASY_COOKIE = "ada-easy";
export const EASY_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
export const EASY_SCALES = [1.25, 1.5, 1.75] as const;
export type EasyScale = (typeof EASY_SCALES)[number];
/** Smallest tap target in Kolay mod, CSS px (the normal site uses 44). */
export const EASY_MIN_TAP = 56;
/** Total ceiling for text size relative to the design size (browser zoom on top still wins). */
export const EASY_MAX_SCALE = 1.75;

export interface EasyPrefs {
  enabled: boolean;
  scale: EasyScale;
  /** AAA high-contrast ink (on by default in Kolay mod). */
  contrast: boolean;
  /** Big "Dinle" read-aloud button on stories. */
  readAloud: boolean;
}

export const DEFAULT_EASY: EasyPrefs = { enabled: false, scale: 1.25, contrast: true, readAloud: true };

export function normalizeEasy(raw: Partial<EasyPrefs> | null | undefined): EasyPrefs {
  const r = raw ?? {};
  const scale = EASY_SCALES.find((s) => s === r.scale) ?? DEFAULT_EASY.scale;
  return {
    enabled: r.enabled === true,
    scale,
    contrast: typeof r.contrast === "boolean" ? r.contrast : DEFAULT_EASY.contrast,
    readAloud: typeof r.readAloud === "boolean" ? r.readAloud : DEFAULT_EASY.readAloud,
  };
}

export function serializeEasy(p: EasyPrefs): string {
  return `${p.enabled ? 1 : 0}:${p.scale}:${p.contrast ? 1 : 0}:${p.readAloud ? 1 : 0}`;
}

/** Parse the cookie value; anything malformed means "off" with defaults (never throws). */
export function parseEasy(value: string | null | undefined): EasyPrefs {
  if (!value) return { ...DEFAULT_EASY };
  let raw = value;
  try {
    raw = decodeURIComponent(value);
  } catch {
    return { ...DEFAULT_EASY };
  }
  const [on, scale, contrast, read] = raw.split(":");
  return normalizeEasy({
    enabled: on === "1",
    scale: Number(scale) as EasyScale,
    contrast: contrast === undefined ? undefined : contrast === "1",
    readAloud: read === undefined ? undefined : read === "1",
  });
}

export function easyFromCookieHeader(header: string | null | undefined): EasyPrefs {
  if (!header) return { ...DEFAULT_EASY };
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === EASY_COOKIE) return parseEasy(part.slice(eq + 1).trim());
  }
  return { ...DEFAULT_EASY };
}

export function serializeEasyCookie(p: EasyPrefs): string {
  return `${EASY_COOKIE}=${serializeEasy(p)}; Path=/; Max-Age=${EASY_COOKIE_MAX_AGE}; SameSite=Lax`;
}

/** Attributes for `<html>`: `data-easy` is only present when the mode is on. */
export function easyAttrs(p: EasyPrefs): Record<string, string> {
  if (!p.enabled) return {};
  const a: Record<string, string> = { "data-easy": "1", "data-easy-scale": String(p.scale) };
  if (p.contrast) a["data-easy-contrast"] = "1";
  if (p.readAloud) a["data-easy-read"] = "1";
  return a;
}

export function easyTextScale(p: EasyPrefs): number {
  return p.enabled ? p.scale : 1;
}

export function easyTapTarget(base: number, p: EasyPrefs): number {
  return p.enabled ? Math.max(base, EASY_MIN_TAP) : base;
}

/** Headlines grow gentler than body text (a 36 px display line at 1.75x would not fit a 390 px screen). */
export function easyHeadlineScale(scale: number): number {
  return 1 + (scale - 1) * 0.6;
}

/** sRGB mix, same maths as CSS `color-mix(in srgb, a p%, b)`. Colours are #RRGGBB. */
export function mixHex(a: string, b: string, aShare: number): string {
  const pa = hexParts(a);
  const pb = hexParts(b);
  const out = pa.map((v, i) => Math.round(v * aShare + (pb[i] as number) * (1 - aShare)));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}
function hexParts(c: string): number[] {
  const h = c.replace("#", "");
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16));
}
export function contrastRatio(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = hexParts(c).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const la = lum(a);
  const lb = lum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Static pre-paint script: copies the cookie into `<html data-easy*>` before first paint (CDN-cached HTML
 * has no per-user state). Keep it tiny; it must mirror `parseEasy`/`easyAttrs` (a test runs both).
 */
export const easyInitScript = `(function(){try{var m=document.cookie.match(/(?:^|; )${EASY_COOKIE}=([^;]*)/);if(!m)return;var p=decodeURIComponent(m[1]).split(":");if(p[0]!=="1")return;var d=document.documentElement,s=p[1];if(s!=="1.5"&&s!=="1.75")s="1.25";d.setAttribute("data-easy","1");d.setAttribute("data-easy-scale",s);if(p[2]!=="0")d.setAttribute("data-easy-contrast","1");if(p[3]!=="0")d.setAttribute("data-easy-read","1")}catch(e){}})();`;
