import { DEFAULT_LOCALE, LOCALES, type LocaleCode, resolveLocale } from "@ada/shared";
import { reloadAppAsync } from "expo";
import { getLocales } from "expo-localization";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";
import { formatClock, formatRelative } from "@/lib/format";
import { KEYS, readJson, writeJson } from "@/lib/storage";
import { applyDirection, currentIsRtl } from "./rtl";
import { createAppTranslator, type T } from "./translator";

export type LocalePreference = "auto" | LocaleCode;

export interface I18n {
  t: T;
  locale: LocaleCode;
  /** BCP-47 tag for Intl. */
  intl: string;
  /** Direction of the selected locale. */
  dir: "ltr" | "rtl";
  /** Direction the UI is currently laid out in (native flips only after a restart). */
  isRTL: boolean;
  preference: LocalePreference;
  setLocale: (p: LocalePreference) => void;
  /** True after switching between LTR and RTL on native: show the restart prompt. */
  needsRestart: boolean;
  locales: typeof LOCALES;
  relative: (at: string | number | Date) => string;
  clock: (at: string | number | Date) => string;
  number: (n: number, opts?: Intl.NumberFormatOptions) => string;
  ready: boolean;
}

const I18nContext = createContext<I18n | null>(null);

export function deviceLocale(): LocaleCode {
  try {
    return resolveLocale(
      getLocales()
        .map((l) => l.languageTag)
        .join(","),
    );
  } catch {
    return DEFAULT_LOCALE;
  }
}

const isPref = (v: unknown): v is LocalePreference => v === "auto" || LOCALES.some((l) => l.code === v);

export function I18nProvider({
  children,
  initialPreference,
}: {
  children: ReactNode;
  initialPreference?: LocalePreference;
}) {
  const [preference, setPref] = useState<LocalePreference>(initialPreference ?? "auto");
  const [ready, setReady] = useState(initialPreference !== undefined);
  const [needsRestart, setNeedsRestart] = useState(false);

  useEffect(() => {
    if (initialPreference !== undefined) return;
    let alive = true;
    readJson<unknown>(KEYS.locale, "auto").then((v) => {
      if (!alive) return;
      setPref(isPref(v) ? v : "auto");
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [initialPreference]);

  const locale: LocaleCode = preference === "auto" ? deviceLocale() : preference;
  const t = useMemo(() => createAppTranslator(locale), [locale]);

  useEffect(() => {
    if (!ready) return;
    const r = applyDirection(t.dir, locale);
    setNeedsRestart(r.needsRestart);
    // the native layout direction only changes after a reload: do it now so no screen shows the old (mirrored) layout
    if (r.needsRestart) void reloadAppAsync();
  }, [ready, t.dir, locale]);

  const setLocale = useCallback((p: LocalePreference) => {
    setPref(p);
    void writeJson(KEYS.locale, p);
  }, []);

  const value = useMemo<I18n>(
    () => ({
      t,
      locale,
      intl: t.intl,
      dir: t.dir,
      isRTL: Platform.OS === "web" ? t.dir === "rtl" : currentIsRtl(),
      preference,
      setLocale,
      needsRestart,
      locales: LOCALES,
      relative: (at) => formatRelative(at, locale, t.intl),
      clock: (at) => formatClock(at, t.intl),
      number: (n, opts) => new Intl.NumberFormat(t.intl, opts).format(n),
      ready,
    }),
    [t, locale, preference, setLocale, needsRestart, ready],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(I18nContext);
  if (!v) throw new Error("useI18n must be used inside <I18nProvider>");
  return v;
}
