import Constants from "expo-constants";
import { Platform } from "react-native";
import { resolveApiConfig } from "./api-url";

const extra = (Constants.expoConfig?.extra ?? {}) as {
  apiUrl?: string | null;
  siteUrl?: string;
  variant?: string;
};

/** EXPO_PUBLIC_* values are inlined by Metro at build time (process.env.X must be written literally). */
export const API_CONFIG = resolveApiConfig({
  explicit: process.env.EXPO_PUBLIC_API_URL || extra.apiUrl,
  hostUri: Constants.expoConfig?.hostUri ?? null,
  platform: Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web",
  webOrigin: Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : null,
  webHostname: Platform.OS === "web" && typeof window !== "undefined" ? window.location.hostname : null,
  dev: __DEV__,
  productionUrl: "https://api.adahaber.example", // PLACEHOLDER (same as eas.json production)
});
/** Never crashes; when `API_CONFIG.source === "unconfigured"` the root layout shows a configuration error screen. */
export const API_URL = API_CONFIG.url;

export const SITE_URL = process.env.EXPO_PUBLIC_SITE_URL || extra.siteUrl || "https://adahaber.example";
export const APP_VERSION = Constants.expoConfig?.version ?? "0.0.0";
export const APP_VARIANT = extra.variant ?? "production";
export const PLATFORM: "ios" | "android" | "web" =
  Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web";
/** QA-only URL overrides on Expo-web, enabled by building with EXPO_PUBLIC_QA=1. */
export const QA_ENABLED = process.env.EXPO_PUBLIC_QA === "1";
