import { I18nManager, Platform } from "react-native";

/**
 * Apply the layout direction for a locale. Native: I18nManager.forceRTL only takes effect after a
 * restart, so we report `needsRestart` and the UI shows the documented prompt. Web: `dir` on <html>
 * is enough (react-native-web resolves start/end from it).
 */
export function applyDirection(dir: "ltr" | "rtl", lang?: string): { needsRestart: boolean } {
  if (Platform.OS === "web") {
    if (typeof document !== "undefined") {
      document.documentElement.dir = dir;
      if (lang) document.documentElement.lang = lang;
    }
    return { needsRestart: false };
  }
  const wantRtl = dir === "rtl";
  I18nManager.allowRTL(true);
  if (I18nManager.isRTL !== wantRtl) {
    I18nManager.forceRTL(wantRtl);
    return { needsRestart: true };
  }
  return { needsRestart: false };
}

/** Direction the UI is actually laid out in right now (differs from the chosen locale until restart). */
export function currentIsRtl(): boolean {
  if (Platform.OS === "web") return typeof document !== "undefined" && document.documentElement.dir === "rtl";
  return I18nManager.isRTL;
}
