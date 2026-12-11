import { DarkTheme, DefaultTheme, ThemeProvider as NavThemeProvider } from "expo-router";
import { type ReactNode, useEffect } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { installAnalytics } from "@/data/analytics";
import { setApiLocale } from "@/data/api";
import { loadDeviceState } from "@/data/device";
import { useOutboxSync } from "@/data/personal";
import { PrefsProvider, usePrefs } from "@/data/prefs";
import { QueryProvider } from "@/data/query-provider";
import { I18nProvider, type LocalePreference, useI18n } from "@/i18n";
import { qaOverrides } from "@/lib/qa";
import { ThemeProvider, useTheme } from "@/theme";
import { MiniPlayerProvider } from "./MiniPlayer";
import { ThemeReveal } from "./ThemeReveal";
import { ChromeInsetsProvider, ToastProvider } from "./Toast";

function Bridge({ children, onReady }: { children: ReactNode; onReady: () => void }) {
  const { colors, isDark, ready: themeReady } = useTheme();
  const { locale, ready: i18nReady } = useI18n();
  const { ready: prefsReady } = usePrefs();
  useOutboxSync();
  useEffect(() => setApiLocale(locale), [locale]);
  useEffect(() => {
    void loadDeviceState();
    installAnalytics();
  }, []);
  const ready = themeReady && i18nReady && prefsReady;
  useEffect(() => {
    if (ready) onReady();
  }, [ready, onReady]);
  const base = isDark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.brand,
      background: colors.bg,
      card: colors.surface,
      text: colors.text1,
      border: colors.border,
      notification: colors.breaking,
    },
  };
  if (!ready) return null;
  return (
    <NavThemeProvider value={navTheme}>
      {children}
      <ThemeReveal />
    </NavThemeProvider>
  );
}

/** Every provider the app needs, in dependency order. `onReady` fires once persisted theme/locale/prefs are loaded. */
export function AppProviders({ children, onReady }: { children: ReactNode; onReady: () => void }) {
  const qa = qaOverrides();
  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <ThemeProvider initialMode={qa.theme}>
          <I18nProvider initialPreference={qa.lang as LocalePreference | undefined}>
            <QueryProvider>
              <PrefsProvider>
                <ChromeInsetsProvider>
                  <MiniPlayerProvider>
                    <ToastProvider>
                      <Bridge onReady={onReady}>{children}</Bridge>
                    </ToastProvider>
                  </MiniPlayerProvider>
                </ChromeInsetsProvider>
              </PrefsProvider>
            </QueryProvider>
          </I18nProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
