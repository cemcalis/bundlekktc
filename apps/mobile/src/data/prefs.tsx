import type { Prefs } from "@ada/shared";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useI18n } from "@/i18n";
import { setHapticsEnabled } from "@/lib/haptics";
import { KEYS, readJson, writeJson } from "@/lib/storage";
import { useTheme } from "@/theme";
import { setAnalyticsEnabled } from "./analytics";
import { api } from "./api";
import { useDeviceState } from "./device";

/** Local-first preferences. Theme and locale have their own providers; this holds the rest. */
export interface LocalPrefs {
  region: Prefs["region"];
  district: Prefs["district"];
  headlineMode: Prefs["headlineMode"];
  /** 0..3 -> in-app text scale on top of the OS font scale. */
  textSize: number;
  analyticsOptOut: boolean;
  haptics: boolean;
  /** Feed order: newest first or most read. Local only. */
  feedSort: "latest" | "popular";
  /** Feed layout: big cards or a dense list. Local only. */
  feedDensity: "card" | "list";
}

export const DEFAULT_PREFS: LocalPrefs = {
  region: "kktc",
  district: null,
  headlineMode: "neutral",
  textSize: 1,
  analyticsOptOut: false,
  haptics: true,
  feedSort: "latest",
  feedDensity: "card",
};

export const TEXT_SCALE = [0.92, 1, 1.12, 1.25] as const;

interface PrefsApi {
  prefs: LocalPrefs;
  setPref: <K extends keyof LocalPrefs>(key: K, value: LocalPrefs[K]) => void;
  textScale: number;
  ready: boolean;
}
const Ctx = createContext<PrefsApi | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<LocalPrefs>(DEFAULT_PREFS);
  const [ready, setReady] = useState(false);
  const { hasDevice } = useDeviceState();
  const { mode } = useTheme();
  const { locale } = useI18n();

  useEffect(() => {
    let alive = true;
    readJson<Partial<LocalPrefs>>(KEYS.prefs, {}).then((p) => {
      if (!alive) return;
      setPrefs({ ...DEFAULT_PREFS, ...p });
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const setPref = useCallback<PrefsApi["setPref"]>((key, value) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      void writeJson(KEYS.prefs, next);
      return next;
    });
  }, []);

  useEffect(() => setAnalyticsEnabled(!prefs.analyticsOptOut), [prefs.analyticsOptOut]);
  useEffect(() => setHapticsEnabled(prefs.haptics), [prefs.haptics]);

  // Mirror to the server profile once a device exists (debounced; failures are ignored, local stays the truth).
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!ready || !hasDevice) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api.devices
        .patchPrefs({
          region: prefs.region,
          district: prefs.district,
          headlineMode: prefs.headlineMode,
          textSize: prefs.textSize,
          analyticsOptOut: prefs.analyticsOptOut,
          theme: mode === "auto" ? "system" : mode,
          locale,
        })
        .catch(() => undefined);
    }, 800);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [ready, hasDevice, prefs, mode, locale]);

  const value = useMemo<PrefsApi>(
    () => ({ prefs, setPref, textScale: TEXT_SCALE[Math.min(3, Math.max(0, prefs.textSize))] ?? 1, ready }),
    [prefs, setPref, ready],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): PrefsApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePrefs must be used inside <PrefsProvider>");
  return v;
}
