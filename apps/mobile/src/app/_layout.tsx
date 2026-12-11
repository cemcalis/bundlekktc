import "@/lib/intl-polyfill";
import { type ErrorBoundaryProps, Stack, usePathname, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";
import { HeroTransitionHost } from "@/components/HeroTransition";
import { AppProviders } from "@/components/Providers";
import { FKEYS } from "@/features/common/keys";
import { DigestMiniBridge } from "@/features/digest/MiniBridge";
import { GrowthHost } from "@/features/growth/GrowthHost";
import { PushBridge } from "@/features/push/PushBridge";
import { SummaryHost } from "@/features/reader/SummarySheet";
import { WidgetBridge } from "@/features/widgets/WidgetBridge";
import { API_CONFIG } from "@/lib/env";
import { QaRemote } from "@/lib/QaRemote";
import { qaOverrides } from "@/lib/qa";
import { readJson } from "@/lib/storage";
import { useTheme } from "@/theme";
import { useAppFonts } from "@/theme/fonts";

// Hold the native splash until fonts + persisted theme/locale/prefs are ready (no flash of wrong theme).
SplashScreen.preventAutoHideAsync().catch(() => undefined);
SplashScreen.setOptions({ duration: 250, fade: true });

/** Sends first-run users to onboarding (only when they land on the root, so deep links still work). */
function OnboardingGate() {
  const router = useRouter();
  const path = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once at launch
  useEffect(() => {
    if (path !== "/" || qaOverrides().skipOnboarding) return;
    void readJson<boolean>(FKEYS.onboarded, false).then((done) => {
      if (!done) router.replace("/onboarding");
    });
  }, []);
  return null;
}

// The root boundary renders outside ThemeProvider, so it carries its own literal palette.
const BG_DARK = "#0E1116"; // ada-allow-color
const BG_LIGHT = "#FAF8F4"; // ada-allow-color
const FG_DARK = "#F2EFE9"; // ada-allow-color
const FG_LIGHT = "#16130F"; // ada-allow-color
const BRAND = "#0B6E69"; // ada-allow-color
const ON_BRAND = "#FFFFFF"; // ada-allow-color
/** Root boundary renders outside the providers, so it uses plain RN primitives (bilingual, system theme). */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const dark = useColorScheme() === "dark";
  return (
    <View style={[boundary.wrap, { backgroundColor: dark ? BG_DARK : BG_LIGHT }]}>
      <Text style={[boundary.title, { color: dark ? FG_DARK : FG_LIGHT }]}>
        Bir şeyler ters gitti / Something went wrong
      </Text>
      <Pressable accessibilityRole="button" onPress={retry} style={boundary.btn}>
        <Text style={boundary.btnText}>Tekrar dene / Retry</Text>
      </Pressable>
    </View>
  );
}
const boundary = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 16 },
  title: { fontSize: 18, fontWeight: "600", textAlign: "center" },
  btn: { backgroundColor: BRAND, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 999 },
  btnText: { color: ON_BRAND, fontWeight: "600" },
});

/** Production build shipped without EXPO_PUBLIC_API_URL: say so plainly instead of failing every request. */
function ConfigError() {
  const dark = useColorScheme() === "dark";
  const fg = dark ? FG_DARK : FG_LIGHT;
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);
  return (
    <View style={[boundary.wrap, { backgroundColor: dark ? BG_DARK : BG_LIGHT }]} accessibilityRole="alert">
      <Text style={[boundary.title, { color: fg }]}>
        API adresi yapılandırılmamış / API URL is not configured
      </Text>
      <Text style={{ color: fg, textAlign: "center" }}>
        Bu sürüm EXPO_PUBLIC_API_URL olmadan derlenmiş. / This build was made without EXPO_PUBLIC_API_URL.
      </Text>
    </View>
  );
}

function Shell() {
  const { colors, isDark, reducedMotion } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <OnboardingGate />
      <QaRemote />
      <PushBridge />
      <WidgetBridge />
      <DigestMiniBridge />
      <SummaryHost />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
          animation: reducedMotion ? "fade" : "default",
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="story/[ref]" options={{ animation: "fade", animationDuration: 240 }} />
        <Stack.Screen name="article/[ref]" />
        <Stack.Screen name="service/[kind]" />
        <Stack.Screen name="onboarding" options={{ animation: "fade", gestureEnabled: false }} />
        <Stack.Screen name="ask" options={{ presentation: "modal" }} />
      </Stack>
      <HeroTransitionHost />
      <GrowthHost />
    </>
  );
}

export default function RootLayout() {
  const fontsReady = useAppFonts();
  const [providersReady, setProvidersReady] = useState(false);
  const onReady = useCallback(() => setProvidersReady(true), []);
  useEffect(() => {
    if (fontsReady && providersReady) SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsReady, providersReady]);
  if (API_CONFIG.source === "unconfigured") return <ConfigError />;
  if (!fontsReady) return null;
  return (
    <AppProviders onReady={onReady}>
      <Shell />
    </AppProviders>
  );
}
