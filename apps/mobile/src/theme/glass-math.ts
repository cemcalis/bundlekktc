/**
 * Pure glass maths (no native imports, unit-tested in test/glass.test.ts).
 *
 * A glass surface is: material (Liquid Glass / blur / nothing) + a deterministic *wash* (the theme
 * surface colour at a fixed alpha) + content. Legibility never depends on what is behind the glass:
 * the alphas below are chosen so text keeps WCAG AA over the worst possible backdrop (pure black under
 * a light theme, pure white under a dark theme). The test enforces it.
 */

export type GlassMode = "liquid" | "blur" | "solid";
/** What the content on the glass is: body text, icons/graphics only, or white text on a photo. */
export type GlassTier = "text" | "icon" | "image";

const hex = (n: number) =>
  Math.round(Math.min(255, Math.max(0, n)))
    .toString(16)
    .padStart(2, "0");

/** `#RRGGBB` + alpha 0..1 -> `#RRGGBBAA` (React Native accepts 8-digit hex). */
export function withAlpha(color: string, alpha: number): string {
  const c = color.startsWith("#") ? color.slice(1, 7) : color;
  return `#${c}${hex(alpha * 255)}`;
}

export function parseHex(color: string): [number, number, number] {
  const c = color.replace("#", "");
  return [
    Number.parseInt(c.slice(0, 2), 16),
    Number.parseInt(c.slice(2, 4), 16),
    Number.parseInt(c.slice(4, 6), 16),
  ];
}

const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
export function luminance([r, g, b]: [number, number, number]): number {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
export function contrast(a: string, b: string): number {
  const la = luminance(parseHex(a));
  const lb = luminance(parseHex(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Composite `fg` (with alpha) over an opaque `bg`; both `#RRGGBB`. */
export function over(fg: string, alpha: number, bg: string): string {
  const f = parseHex(fg);
  const b = parseHex(bg);
  return `#${f.map((v, i) => hex(v * alpha + (b[i] ?? 0) * (1 - alpha))).join("")}`;
}

/**
 * Wash alpha per mode and tier. `solid` (reduce transparency / high contrast / no blur support) is
 * almost opaque. `liquid` is lower because the system material adapts to the backdrop by itself
 * (tint flips with luminance); blur/solid are the guaranteed-AA path.
 */
export const WASH: Record<GlassMode, Record<GlassTier, { light: number; dark: number }>> = {
  solid: {
    text: { light: 0.97, dark: 0.97 },
    icon: { light: 0.95, dark: 0.95 },
    image: { light: 0.88, dark: 0.88 },
  },
  blur: {
    text: { light: 0.84, dark: 0.86 },
    icon: { light: 0.58, dark: 0.6 },
    image: { light: 0.62, dark: 0.62 },
  },
  liquid: {
    text: { light: 0.56, dark: 0.6 },
    icon: { light: 0.3, dark: 0.34 },
    image: { light: 0.42, dark: 0.42 },
  },
};

export const washAlpha = (mode: GlassMode, tier: GlassTier, scheme: "light" | "dark") =>
  WASH[mode][tier][scheme];

/**
 * `lite` material (no native blur): the wash alone, translucent enough that an Aura backdrop reads
 * through. Only valid on a *known* backdrop (screen bg + Aura, never an arbitrary photo), where the
 * worst case is `bg` plus the strongest Aura wash; test/glass.test.ts asserts AA there.
 */
export const LITE_ALPHA = { light: 0.74, dark: 0.76 } as const;
/** Keys, tiles and chips drawn directly on an Aura backdrop (no panel behind): fill alpha of `surfaceRaised`. */
export const CONTROL_ALPHA = { light: 0.82, dark: 0.8 } as const;
/** Aura wash (see components/Aura.tsx): one category-colour band at the top, only where a tint is given. */
export const AURA_ALPHA = { light: 0.1, dark: 0.18 } as const;

/** Blur strength 1..100 per mode (expo-blur intensity). */
export const BLUR_INTENSITY = { bar: 55, card: 40, chip: 30, sheet: 70 } as const;

/**
 * Worst-case text/background contrast of a wash over the harshest backdrop for the scheme.
 * `washColor` is the surface colour, `ink` the text colour used on it.
 */
export function worstCaseContrast(
  washColor: string,
  alpha: number,
  ink: string,
  scheme: "light" | "dark",
  black: string,
  white: string,
): number {
  const backdrops = scheme === "light" ? [black, white] : [black, white];
  return Math.min(...backdrops.map((bd) => contrast(over(washColor, alpha, bd), ink)));
}
