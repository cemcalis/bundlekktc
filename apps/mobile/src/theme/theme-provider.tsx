import {
  autoIsDark,
  hitSlop,
  imageScrim,
  layout,
  motion,
  nativeCategoryColors,
  nativeColors,
  radii,
  shadow as shadowFor,
  spacing,
  type ThemeName,
  type TypeRole,
  textStyle,
  zIndex,
} from "@ada/tokens";
import * as SystemUI from "expo-system-ui";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Appearance, Platform, useColorScheme } from "react-native";
import { KEYS, readJson, writeJson } from "@/lib/storage";
import { useReducedMotion } from "./reduced-motion";
import {
  DEFAULT_SENIOR,
  highContrastColors,
  normalizeSenior,
  type SeniorPrefs,
  seniorFontCap,
  seniorTapTarget,
  seniorTextScale,
} from "./senior";

/** AsyncStorage key of the Kolay mod (senior mode) preferences. Theme owns it so it applies before any screen paints. */
export const SENIOR_KEY = "ada.senior";

/** `auto` = by local time: dark from 19:00 to 07:00. Pure black (OLED) is simply what dark is. */
export type ThemeMode = "system" | "light" | "dark" | "auto";
export type Colors = (typeof nativeColors)["light"];
export type CategoryTone = (typeof nativeCategoryColors)["light"]["gundem"];

export interface Theme {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  /** Resolved light/dark (`system` follows the OS, `auto` the clock). */
  scheme: ThemeName;
  isDark: boolean;
  colors: Colors;
  /** Always-white ink for text/icons on photos and scrims (same in light and dark). */
  onImage: string;
  category: (slug: string) => CategoryTone;
  /** Ready-to-spread text style for a type role (fontFamily, size, line, tracking). */
  text: typeof textStyle;
  shadow: (level: 0 | 1 | 2 | 3 | 4) => ReturnType<typeof shadowFor>;
  scrim: ReturnType<typeof imageScrim>;
  spacing: typeof spacing;
  radii: typeof radii;
  layout: typeof layout;
  motion: typeof motion;
  zIndex: typeof zIndex;
  hitSlop: typeof hitSlop;
  /** True when the OS asks for it OR Kolay mod is on (no motion, no parallax, no springs). */
  reducedMotion: boolean;
  /** Kolay mod (senior mode): persisted, applies to every screen. */
  senior: SeniorPrefs;
  setSenior: (patch: Partial<SeniorPrefs>) => void;
  /** Convenience: `senior.enabled`. */
  isSenior: boolean;
  /** In-app text multiplier from Kolay mod (1 when off). */
  seniorScale: number;
  /** `maxFontSizeMultiplier` that keeps scale x OS font scale under the 2.2x ceiling. */
  seniorFontCap: number;
  /** Smallest tap target: 56 in Kolay mod, 44 otherwise. */
  minTap: number;
  /** False until the persisted mode has been read (hold the splash until then). */
  ready: boolean;
}

const ThemeContext = createContext<Theme | null>(null);

function resolveColors(
  mode: ThemeMode,
  system: ThemeName,
  hour: number,
): { scheme: ThemeName; colors: Colors } {
  const scheme = mode === "system" ? system : mode === "auto" ? (autoIsDark(hour) ? "dark" : "light") : mode;
  return { scheme, colors: nativeColors[scheme] };
}

export function ThemeProvider({ children, initialMode }: { children: ReactNode; initialMode?: ThemeMode }) {
  const system = useColorScheme() === "dark" ? "dark" : "light";
  const [mode, setModeState] = useState<ThemeMode>(initialMode ?? "system");
  const [ready, setReady] = useState(initialMode !== undefined);
  const [hour, setHour] = useState(() => new Date().getHours());
  useEffect(() => {
    if (mode !== "auto") return;
    const tick = () => setHour(new Date().getHours());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [mode]);
  const [senior, setSeniorState] = useState<SeniorPrefs>(DEFAULT_SENIOR);
  const osReducedMotion = useReducedMotion();
  const reducedMotion = osReducedMotion || senior.enabled;

  useEffect(() => {
    let alive = true;
    readJson<unknown>(SENIOR_KEY, null).then((raw) => {
      if (alive) setSeniorState(normalizeSenior(raw));
    });
    return () => {
      alive = false;
    };
  }, []);

  const setSenior = useCallback((patch: Partial<SeniorPrefs>) => {
    setSeniorState((prev) => {
      const next = normalizeSenior({ ...prev, ...patch });
      void writeJson(SENIOR_KEY, next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (initialMode !== undefined) return;
    let alive = true;
    readJson<ThemeMode>(KEYS.themeMode, "system").then((m) => {
      if (!alive) return;
      // "amoled" (removed: dark is pure black now) migrates to dark
      setModeState(
        m === ("amoled" as string) ? "dark" : ["system", "light", "dark", "auto"].includes(m) ? m : "system",
      );
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [initialMode]);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    void writeJson(KEYS.themeMode, m);
  }, []);

  const resolved = resolveColors(mode, system, hour);
  const { scheme } = resolved;
  const colors = useMemo(
    () =>
      senior.enabled && senior.highContrast
        ? (highContrastColors(
            resolved.colors as unknown as Record<string, string>,
            scheme,
          ) as unknown as Colors)
        : resolved.colors,
    [senior.enabled, senior.highContrast, resolved.colors, scheme],
  );

  // Tell the OS about an explicit choice so native chrome (status/navigation bar buttons, dialogs,
  // keyboard) follows the in-app theme; `null` hands control back to the system.
  useEffect(() => {
    if (Platform.OS === "web") return;
    Appearance.setColorScheme(mode === "system" ? "unspecified" : scheme);
  }, [mode, scheme]);

  // System UI background (shown during overscroll, keyboard transitions and window resizes).
  useEffect(() => {
    if (Platform.OS === "web") return;
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, [colors.bg]);

  const value = useMemo<Theme>(
    () => ({
      mode,
      setMode,
      scheme,
      isDark: scheme === "dark",
      colors,
      onImage: nativeColors.light.surface,
      category: (slug) => {
        const set = nativeCategoryColors[scheme];
        return (set as Record<string, CategoryTone>)[slug] ?? set.gundem;
      },
      text: textStyle,
      shadow: (level) => shadowFor(level, scheme),
      scrim: imageScrim(scheme),
      spacing,
      radii,
      layout,
      motion,
      zIndex,
      hitSlop,
      reducedMotion,
      senior,
      setSenior,
      isSenior: senior.enabled,
      seniorScale: seniorTextScale(senior),
      seniorFontCap: seniorFontCap(senior),
      minTap: seniorTapTarget(44, senior),
      ready,
    }),
    [mode, setMode, scheme, colors, reducedMotion, senior, setSenior, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const v = useContext(ThemeContext);
  if (!v) throw new Error("useTheme must be used inside <ThemeProvider>");
  return v;
}

export type { TypeRole };
