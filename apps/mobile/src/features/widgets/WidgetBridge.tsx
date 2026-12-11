import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { usePrefs } from "@/data";
import { useI18n } from "@/i18n";
import { API_URL } from "@/lib/env";
import { readJson } from "@/lib/storage";
import { FOREGROUND_REFRESH_MS } from "./config";
import { syncWidgets, widgetsAvailable } from "./native";

export const WIDGET_PREFS_KEY = "ada.widgets.v1";
export interface WidgetPrefs {
  hubNotification: boolean;
}

/**
 * Keeps the native widgets (iOS App Group, Android AdaWidgets module) in step with the app: API url, language and
 * district on launch and on change, and a refresh whenever the app returns to the foreground (at most every 10 min).
 * Renders nothing; no-op on web and in Expo Go.
 */
export function WidgetBridge() {
  const { locale } = useI18n();
  const { prefs, ready } = usePrefs();
  const last = useRef(0);
  const district = prefs.district;

  useEffect(() => {
    if (!ready || !widgetsAvailable()) return;
    let alive = true;
    const run = async () => {
      const saved = await readJson<WidgetPrefs>(WIDGET_PREFS_KEY, { hubNotification: false });
      if (!alive) return;
      last.current = Date.now();
      await syncWidgets({ apiUrl: API_URL, locale, district }, { hubNotification: saved.hubNotification });
    };
    void run();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active" && Date.now() - last.current > FOREGROUND_REFRESH_MS) void run();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [ready, locale, district]);
  return null;
}
