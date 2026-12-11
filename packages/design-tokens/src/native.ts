/**
 * React-Native-friendly exports: plain numbers/hex, no CSS strings.
 * Usage: const c = nativeColors[useColorScheme() === 'dark' ? 'dark' : 'light'];
 * Fonts: register with expo-font using the `nativeFontAssets` keys (files from @expo-google-fonts/fraunces and /manrope).
 */
import {
  categoryColors,
  colors,
  haptics,
  layout,
  motion,
  nativeFonts,
  radii,
  shadows,
  spacing,
  type ThemeName,
  type TypeRole,
  type,
} from "./tokens";

export const nativeColors = colors;
export const nativeCategoryColors = categoryColors;
export { haptics, layout, motion, nativeFonts, radii, spacing };

/** Keys to pass to useFonts(); require() each from the matching @expo-google-fonts package in apps/mobile. */
export const nativeFontKeys = [
  nativeFonts.display600,
  nativeFonts.display700,
  nativeFonts.sans400,
  nativeFonts.sans600,
  nativeFonts.sans700,
] as const;

const familyFor = (role: "display" | "sans", weight: 400 | 600 | 700): string => {
  if (role === "display") return weight === 700 ? nativeFonts.display700 : nativeFonts.display600;
  return weight === 700 ? nativeFonts.sans700 : weight === 600 ? nativeFonts.sans600 : nativeFonts.sans400;
};

export type NativeTextStyle = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  textTransform?: "uppercase";
  fontVariant?: ["tabular-nums", "lining-nums"];
};

/** Ready-to-spread RN text style. RN has no per-weight fallback for custom fonts, so fontWeight is intentionally omitted. */
export function textStyle(role: TypeRole): NativeTextStyle {
  const s = type[role].mobile;
  return {
    fontFamily: familyFor(s.role, s.weight),
    fontSize: s.size,
    lineHeight: s.line,
    letterSpacing: Math.round(s.tracking * s.size * 100) / 100,
    ...("caps" in s && s.caps ? { textTransform: "uppercase" as const } : {}),
    ...("tabular" in s && s.tabular
      ? { fontVariant: ["tabular-nums", "lining-nums"] as ["tabular-nums", "lining-nums"] }
      : {}),
  };
}

export type NativeShadow = {
  shadowColor: string;
  shadowOffset: { width: number; height: number };
  shadowOpacity: number;
  shadowRadius: number;
  elevation: number;
};

type ShadowRow = readonly [x: number, y: number, opacity: number, radius: number, elevation: number];
const shadowSpec: Record<
  ThemeName,
  { color: string; levels: readonly [ShadowRow, ShadowRow, ShadowRow, ShadowRow, ShadowRow] }
> = {
  light: {
    color: "#000000",
    levels: [
      [0, 0, 0, 0, 0],
      [0, 1, 0.07, 2, 1],
      [0, 4, 0.1, 12, 3],
      [0, 10, 0.14, 24, 6],
      [0, 18, 0.2, 40, 10],
    ],
  },
  dark: {
    color: "#000000",
    levels: [
      [0, 0, 0, 0, 0],
      [0, 1, 0.4, 2, 1],
      [0, 4, 0.45, 12, 3],
      [0, 10, 0.55, 24, 6],
      [0, 18, 0.65, 40, 10],
    ],
  },
};

/** level 0-4. Dark theme leans on surface color + border instead of shadow, so pair e1/e2 with `border` in dark. */
export function shadow(level: 0 | 1 | 2 | 3 | 4, theme: ThemeName = "light"): NativeShadow {
  const spec = shadowSpec[theme];
  const [x, y, o, r, e] = spec.levels[level];
  return {
    shadowColor: spec.color,
    shadowOffset: { width: x, height: y },
    shadowOpacity: o,
    shadowRadius: r,
    elevation: e,
  };
}
export const cssShadows = shadows;

/** Gradient props for expo-linear-gradient scrims. */
export const imageScrim = (theme: ThemeName) => ({
  colors: ["rgba(0,0,0,0)", colors[theme].imageScrim] as const,
  locations: [0.35, 1] as const,
});

/** Hit-slop helper: pad small icon buttons up to the 44 pt minimum. */
export const hitSlop = (size: number) => {
  const p = Math.max(0, Math.ceil((layout.minTouch - size) / 2));
  return { top: p, bottom: p, left: p, right: p };
};
