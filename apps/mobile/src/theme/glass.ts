import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import { useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import type { GlassMode } from "./glass-math";

export * from "./glass-math";

/**
 * Which material to draw glass with, resolved once per launch plus live accessibility prefs:
 *  - `liquid`: iOS 26+ (UIGlassEffect via expo-glass-effect)
 *  - `blur`: older iOS (UIVisualEffectView), Android 12+ (Dimezis RenderEffect blur against a target
 *    view), web (CSS backdrop-filter)
 *  - `solid`: reduce transparency (iOS), high text contrast (Android), prefers-reduced-transparency /
 *    prefers-contrast (web), Android < 12, or no backdrop-filter support
 */
let liquid: boolean | undefined;
function liquidSupported(): boolean {
  if (liquid === undefined) {
    try {
      liquid = Platform.OS === "ios" && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
    } catch {
      liquid = false;
    }
  }
  return liquid;
}

function androidApi(): number {
  return Platform.OS === "android" ? Number(Platform.Version) : 0;
}

function webSolid(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  const css = (window as { CSS?: { supports?: (q: string) => boolean } }).CSS;
  const supportsBlur =
    !!css?.supports?.("(backdrop-filter: blur(2px))") ||
    !!css?.supports?.("(-webkit-backdrop-filter: blur(2px))");
  const mm = (q: string) => window.matchMedia?.(q).matches ?? false;
  return !supportsBlur || mm("(prefers-reduced-transparency: reduce)") || mm("(prefers-contrast: more)");
}

interface Prefs {
  reduceTransparency: boolean;
}
let prefs: Prefs = { reduceTransparency: false };
const listeners = new Set<() => void>();
let started = false;
function set(next: boolean) {
  if (prefs.reduceTransparency === next) return;
  prefs = { reduceTransparency: next };
  for (const l of listeners) l();
}
function start() {
  if (started) return;
  started = true;
  if (Platform.OS === "web") {
    set(webSolid());
    return;
  }
  if (Platform.OS === "ios") {
    let rt = false;
    let dc = false;
    const sync = () => set(rt || dc);
    AccessibilityInfo.isReduceTransparencyEnabled().then(
      (v) => {
        rt = v;
        sync();
      },
      () => undefined,
    );
    AccessibilityInfo.isDarkerSystemColorsEnabled().then(
      (v) => {
        dc = v;
        sync();
      },
      () => undefined,
    );
    AccessibilityInfo.addEventListener("reduceTransparencyChanged", (v) => {
      rt = v;
      sync();
    });
    AccessibilityInfo.addEventListener("darkerSystemColorsChanged", (v) => {
      dc = v;
      sync();
    });
    return;
  }
  AccessibilityInfo.isHighTextContrastEnabled().then(set, () => undefined);
  AccessibilityInfo.addEventListener("highTextContrastChanged", set);
}
const subscribe = (cb: () => void) => {
  start();
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
const snapshot = () => prefs.reduceTransparency;

/** Resolved glass material for this device and accessibility settings. */
export function useGlassMode(): GlassMode {
  const reduce = useSyncExternalStore(subscribe, snapshot, () => false);
  if (reduce) return "solid";
  if (liquidSupported()) return "liquid";
  if (Platform.OS === "android" && androidApi() < 31) return "solid";
  return "blur";
}

export const isLiquid = () => liquidSupported();
