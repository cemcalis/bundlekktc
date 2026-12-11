import { Platform } from "react-native";
import { QA_ENABLED } from "./env";

/**
 * QA-only URL overrides for Expo-web screenshots (build with EXPO_PUBLIC_QA=1):
 * ?qa_theme=light|dark|auto|system  ?qa_lang=tr|en|ar|...
 * Never active in store builds (the flag is inlined at build time and unset there).
 */
export function qaOverrides(): {
  theme?: "system" | "light" | "dark" | "auto";
  lang?: string;
  skipOnboarding?: boolean;
} {
  if (!QA_ENABLED || Platform.OS !== "web" || typeof window === "undefined") return {};
  const q = new URLSearchParams(window.location.search);
  const theme = q.get("qa_theme");
  return {
    theme:
      theme === "light" || theme === "dark" || theme === "auto" || theme === "system" ? theme : undefined,
    lang: q.get("qa_lang") ?? undefined,
    skipOnboarding: q.get("qa_onb") === "0",
  };
}
