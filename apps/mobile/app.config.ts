import type { ConfigContext, ExpoConfig } from "expo/config";
import { colors } from "../../packages/design-tokens/src/tokens.ts";
import { brand } from "../../packages/shared/src/brand.ts";
import withAdaWidgets from "./plugins/withAdaWidgets.ts";

/**
 * Expo config. Name, slug and scheme derive from `brand` (renaming = change brand.ts, then run
 * the rename script). Store identifiers below are PLACEHOLDERS: set real values before submission
 * (see apps/mobile/README.md "Release").
 *
 * Variants: APP_VARIANT=development|preview|production (set per profile in eas.json). Development
 * builds get a different bundle id so they install next to the store build, and allow cleartext
 * HTTP to a LAN API.
 */
const variant = process.env.APP_VARIANT ?? "production";
const isDev = variant === "development";
const isPreview = variant === "preview";
// Release-time overrides, one set per store so iOS and Android release independently
// (docs/RELEASE-IOS.md, docs/RELEASE-ANDROID.md). Remote EAS versioning overrides build numbers on EAS builds.
const env = process.env;
const int = (v: string | undefined, d: number) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : d;
};

const ascii = (s: string) =>
  s
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "");

const slug = brand.slug;
const scheme = ascii(brand.name);
const baseId = env.ADA_BUNDLE_ID ?? brand.bundleId; // PLACEHOLDER (brand.ts)
const suffix = isDev ? ".dev" : isPreview ? ".preview" : ""; // dev/preview install next to the store build
const iosId = `${env.ADA_IOS_BUNDLE_ID ?? baseId}${suffix}`;
const androidId = `${env.ADA_ANDROID_PACKAGE ?? baseId}${suffix}`;
const appName = isDev ? `${brand.name} (dev)` : isPreview ? `${brand.name} (test)` : brand.name;
const version = env.ADA_VERSION ?? "0.1.0"; // user-visible marketing version, shared by both stores
const iosBuildNumber = String(int(env.ADA_IOS_BUILD_NUMBER, 1)); // CFBundleVersion
const androidVersionCode = int(env.ADA_ANDROID_VERSION_CODE, 1); // must increase on every Play upload
const host = brand.domain; // PLACEHOLDER domain (never a real one until the owner registers it)

const LOCALES = ["tr", "en", "de", "ru", "ar", "fa", "el", "fr"];

const build = ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: appName,
  slug,
  scheme,
  version,
  orientation: "default",
  icon: "./assets/images/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: colors.light.bg,
  primaryColor: colors.light.brand,
  ios: {
    // iOS 26 layered (Liquid Glass) icon from scripts/build-brand-assets.mjs; validated with `actool`. PNG fallbacks: icon-dark.png / icon-tinted.png.
    icon: "./assets/brand/AppIcon.icon",
    bundleIdentifier: iosId,
    buildNumber: iosBuildNumber,
    supportsTablet: true,
    associatedDomains: [`applinks:${host}`], // PLACEHOLDER: needs apple-app-site-association on the domain
    config: { usesNonExemptEncryption: false },
    // Widgets (targets/widget) read what the app writes to this shared container: docs/WIDGETS.md.
    entitlements: { "com.apple.security.application-groups": [`group.${iosId}`] },
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      CFBundleAllowMixedLocalizations: true,
      UIBackgroundModes: ["remote-notification"],
    },
    // Apple privacy manifest (required-reason APIs used by React Native / Expo modules) and the
    // data we actually collect. Keep in sync with store/privacy-ios.json and docs/RELEASE-IOS.md.
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyAccessedAPITypes: [
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryUserDefaults",
          NSPrivacyAccessedAPITypeReasons: ["CA92.1"],
        },
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp",
          NSPrivacyAccessedAPITypeReasons: ["C617.1", "0A2A.1", "3B52.1"],
        },
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategorySystemBootTime",
          NSPrivacyAccessedAPITypeReasons: ["35F9.1"],
        },
        {
          NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryDiskSpace",
          NSPrivacyAccessedAPITypeReasons: ["E174.1", "85F4.1"],
        },
      ],
      NSPrivacyCollectedDataTypes: [
        {
          // Anonymous device profile token (follows, mutes, bookmarks). Created lazily; deletable in Settings.
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeDeviceID",
          NSPrivacyCollectedDataTypeLinked: false,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAppFunctionality"],
        },
        {
          // Rotating anonymous analytics id + screen/story ids, no free text, no IP stored.
          NSPrivacyCollectedDataType: "NSPrivacyCollectedDataTypeProductInteraction",
          NSPrivacyCollectedDataTypeLinked: false,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ["NSPrivacyCollectedDataTypePurposeAnalytics"],
        },
      ],
    },
  },
  android: {
    package: androidId,
    versionCode: androidVersionCode,
    // Minimal permission set (store/data-safety-android.json). Everything else Expo modules may merge in is stripped.
    permissions: [
      "android.permission.INTERNET",
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.VIBRATE",
    ],
    blockedPermissions: [
      "android.permission.RECORD_AUDIO",
      "android.permission.CAMERA",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.READ_PHONE_STATE",
      "android.permission.ACCESS_FINE_LOCATION",
      "android.permission.ACCESS_COARSE_LOCATION",
    ],
    adaptiveIcon: {
      backgroundImage: "./assets/images/adaptive-background.png",
      foregroundImage: "./assets/images/adaptive-foreground.png",
      monochromeImage: "./assets/images/adaptive-monochrome.png",
    },
    // Edge-to-edge is always on in SDK 58 (system bars are transparent; screens pad with safe-area insets).
    predictiveBackGestureEnabled: true,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON, // FCM v1: EAS file secret, see README
    intentFilters: [
      {
        action: "VIEW",
        autoVerify: true, // PLACEHOLDER: needs /.well-known/assetlinks.json on the domain
        data: [
          { scheme: "https", host, pathPrefix: "/haber" },
          ...["gundem", "siyaset", "ekonomi", "spor", "teknoloji", "yasam", "magazin", "dunya"].map((c) => ({
            scheme: "https",
            host,
            pathPrefix: `/${c}`,
          })),
          { scheme: "https", host, pathPrefix: "/rehber" },
        ],
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  },
  web: { output: "single", bundler: "metro", favicon: "./assets/images/favicon.png" },
  plugins: [
    "expo-router",
    "@bacons/apple-targets", // iOS WidgetKit extension from targets/widget (docs/WIDGETS.md)
    [
      "expo-splash-screen",
      {
        image: "./assets/images/splash-light.png",
        imageWidth: 200,
        resizeMode: "contain",
        backgroundColor: colors.light.bg,
        dark: { image: "./assets/images/splash-dark.png", backgroundColor: colors.dark.bg },
      },
    ],
    ["expo-localization", { supportedLocales: { ios: LOCALES, android: LOCALES }, supportsRTL: true }],
    ["expo-secure-store", { faceIDPermission: false }],
    "expo-sqlite",
    "expo-asset",
    [
      "expo-notifications",
      {
        icon: "./assets/images/notification-icon.png",
        color: colors.light.brand,
        defaultChannel: "default",
      },
    ],
    [
      "expo-build-properties",
      {
        android: { usesCleartextTraffic: isDev }, // dev API on LAN is plain HTTP; never in preview/production
      },
    ],
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: {
    variant,
    // Omitted (never null) when unset: the Android build embeds app.config as JSON where `null` came out as `{}`, a
    // truthy non-string that crashed resolveApiUrl at launch (found by the release emulator run).
    ...(process.env.EXPO_PUBLIC_API_URL ? { apiUrl: process.env.EXPO_PUBLIC_API_URL } : {}),
    siteUrl: process.env.EXPO_PUBLIC_SITE_URL ?? `https://${host}`,
    eas: { projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID }, // PLACEHOLDER: run `eas init`
  },
});

/**
 * Android widgets, launcher shortcuts and the Haber Merkezi hooks are a config plugin applied by calling it directly
 * (plugins/withAdaWidgets.ts; native code in modules/ada-widgets). Docs: docs/WIDGETS.md.
 */
export default (ctx: ConfigContext): ExpoConfig =>
  withAdaWidgets(build(ctx), {
    brand: brand.name,
    scheme,
    apiUrl: (env.EXPO_PUBLIC_API_URL ?? `https://api.${host}`).replace(/\/$/, ""),
    siteUrl: env.EXPO_PUBLIC_SITE_URL ?? `https://${host}`,
  });
