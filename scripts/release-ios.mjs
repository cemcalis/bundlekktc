#!/usr/bin/env node
/**
 * iOS release preparation. A signed .ipa needs the paid Apple Developer account: it is produced by EAS cloud
 * builders or by `xcodebuild archive` on a Mac with Xcode. This script validates the config, exports the JS bundle,
 * can build an unsigned Release .app for the iOS Simulator locally (--simulator, needs Xcode + CocoaPods) and prints
 * (or, with --eas, runs) the exact EAS / xcodebuild commands.
 *
 *   node scripts/release-ios.mjs                       # validate config + export the iOS JS bundle (Hermes bytecode)
 *   node scripts/release-ios.mjs --profile ios-preview --eas      # + queue a cloud build (needs `eas login`)
 *   node scripts/release-ios.mjs --profile ios-production --eas --submit   # build, then upload to TestFlight
 *   node scripts/release-ios.mjs --check
 *   node scripts/release-ios.mjs --profile development --simulator   # local Release .app for the simulator (prebuild + pods + xcodebuild)
 *
 * Local validation: bundle id, buildNumber, privacy manifest vs store/privacy-ios.json, associated domains, export.
 */
import fs from "node:fs";
import path from "node:path";
import { capture, die, has, log, mobile, parseArgs, readJson, root, run } from "./release-lib.mjs";

const args = parseArgs(process.argv.slice(2), {
  eas: "bool",
  submit: "bool",
  check: "bool",
  "skip-export": "bool",
  simulator: "bool",
});
const profile = args.profile ?? "ios-preview";
if (!["ios-preview", "ios-production", "development"].includes(profile))
  die("--profile must be ios-preview|ios-production|development");
const variant =
  profile === "ios-production" ? "production" : profile === "ios-preview" ? "preview" : "development";
const env = {
  APP_VARIANT: variant,
  EXPO_NO_TELEMETRY: "1",
  CI: "1",
  ADA_IOS_BUILD_NUMBER: process.env.ADA_IOS_BUILD_NUMBER ?? "1",
};

log("Toolchain");
const xcode = has("xcodebuild") && capture("xcodebuild", ["-version"]).ok;
console.log(
  `xcodebuild: ${xcode ? capture("xcodebuild", ["-version"]).out.split("\n")[0] : "NOT AVAILABLE -> no local simulator build / .xcarchive; use EAS (cloud) or a Mac with Xcode"}`,
);
console.log(
  `cocoapods: ${has("pod") ? (capture("pod", ["--version"], { env: { ...process.env, LANG: "en_US.UTF-8" } }).out.match(/\d+\.\d+\.\d+/)?.[0] ?? "?") : "not installed (brew install cocoapods; needed for --simulator)"}`,
);
console.log(
  `eas-cli: ${has("eas") ? capture("eas", ["--version"]).out : "not installed (run via `pnpm dlx eas-cli@latest` or `npm i -g eas-cli`)"}`,
);

log("Resolve config");
const raw = capture("pnpm", ["exec", "expo", "config", "--json", "--type", "public"], {
  cwd: mobile,
  env,
}).out;
const cfg = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
const ios = cfg.ios;
const problems = [];
const need = (c, m) => c || problems.push(m);
need(/^[A-Za-z0-9.-]+$/.test(ios.bundleIdentifier), `bundleIdentifier invalid: ${ios.bundleIdentifier}`);
need(/^\d+(\.\d+){0,2}$/.test(cfg.version), `version must be numeric: ${cfg.version}`);
need(/^\d+(\.\d+){0,2}$/.test(ios.buildNumber), `buildNumber invalid: ${ios.buildNumber}`);
need(
  ios.privacyManifests?.NSPrivacyTracking === false,
  "privacy manifest must declare NSPrivacyTracking=false",
);
need(
  ios.infoPlist?.ITSAppUsesNonExemptEncryption === false,
  "ITSAppUsesNonExemptEncryption must be false (export compliance)",
);
const label = path.join(mobile, "store/privacy-ios.json");
if (fs.existsSync(label)) {
  const declared = (readJson(label).collected ?? [])
    .map((d) => d.manifestType)
    .sort()
    .join();
  const inCfg = (ios.privacyManifests?.NSPrivacyCollectedDataTypes ?? [])
    .map((d) => d.NSPrivacyCollectedDataType)
    .sort()
    .join();
  need(
    declared === inCfg,
    `store/privacy-ios.json (${declared}) and app.config.ts privacy manifest (${inCfg}) disagree`,
  );
} else problems.push("store/privacy-ios.json missing");
if (variant === "production") {
  need(
    !/\.example$/.test(cfg.extra?.siteUrl ?? ""),
    `production siteUrl is still a placeholder (${cfg.extra?.siteUrl}); set EXPO_PUBLIC_SITE_URL in EAS env`,
  );
  need(
    !/^app\.adakktc\./.test(ios.bundleIdentifier),
    `production bundle id is still the placeholder (${ios.bundleIdentifier}); set ADA_IOS_BUNDLE_ID or brand.bundleId`,
  );
}
console.log(
  `bundleId=${ios.bundleIdentifier} version=${cfg.version} build=${ios.buildNumber} variant=${variant}`,
);
if (problems.length) {
  console.log(`${variant === "production" ? "BLOCKERS" : "WARNINGS"}:\n- ${problems.join("\n- ")}`);
  if (variant === "production") process.exitCode = 1;
}
if (args.check) process.exit(process.exitCode ?? 0);

if (!args["skip-export"]) {
  log("expo export --platform ios (JS bundle compiled to Hermes bytecode: catches bundling errors)");
  const dir = path.join(root, ".tmp/releases/ios-export");
  run("pnpm", ["exec", "expo", "export", "--platform", "ios", "--output-dir", dir], { cwd: mobile, env });
  const hbc = fs.readdirSync(path.join(dir, "_expo/static/js/ios")).find((f) => f.endsWith(".hbc"));
  console.log(hbc ? `ok: ${hbc}` : "WARNING: no .hbc produced");
}

if (args.simulator) {
  if (process.platform !== "darwin" || !xcode) die("--simulator needs macOS with Xcode");
  if (!has("pod")) die("CocoaPods missing: brew install cocoapods");
  const utf8 = { ...env, LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" };
  log("expo prebuild --platform ios (generated apps/mobile/ios is gitignored)");
  run("pnpm", ["exec", "expo", "prebuild", "--platform", "ios", "--clean", "--no-install"], {
    cwd: mobile,
    env: utf8,
  });
  const iosDir = path.join(mobile, "ios");
  log("pod install");
  run("pod", ["install"], { cwd: iosDir, env: utf8 });
  const ws = fs.readdirSync(iosDir).find((f) => f.endsWith(".xcworkspace")); // created by pod install
  const scheme = ws.replace(/\.xcworkspace$/, "");
  const dd = path.join(root, ".tmp/releases/ios-sim");
  log(
    `xcodebuild Release for the iOS Simulator (scheme ${scheme}); EXPO_PUBLIC_API_URL / EXPO_PUBLIC_QA are read from the environment`,
  );
  run(
    "xcodebuild",
    [
      "-workspace",
      ws,
      "-scheme",
      scheme,
      "-configuration",
      "Release",
      "-sdk",
      "iphonesimulator",
      "-derivedDataPath",
      dd,
      "build",
    ],
    {
      cwd: iosDir,
      env: {
        ...utf8,
        ...(process.env.EXPO_PUBLIC_API_URL ? { EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL } : {}),
      },
    },
  );
  const app = path.join(dd, "Build/Products/Release-iphonesimulator", `${scheme}.app`);
  console.log(
    `built: ${app}\ninstall: xcrun simctl boot <udid> && xcrun simctl install <udid> "${app}" && xcrun simctl launch <udid> ${ios.bundleIdentifier}`,
  );
}

const build = `cd apps/mobile && APP_VARIANT=${variant} eas build --platform ios --profile ${profile}${args.submit ? " --auto-submit" : ""}`;
log("EAS commands");
console.log(
  `first time:  cd apps/mobile && eas login && eas init   # then set EXPO_PUBLIC_EAS_PROJECT_ID (docs/RELEASE-IOS.md)`,
);
console.log(`build:       ${build}`);
console.log(
  `local archive (needs Apple Developer team + signing certificate on this Mac):\n  cd apps/mobile && APP_VARIANT=${variant} npx expo prebuild --platform ios --clean && cd ios && pod install\n  xcodebuild -workspace <Name>.xcworkspace -scheme <Name> -configuration Release -destination 'generic/platform=iOS' -archivePath build/Ada.xcarchive DEVELOPMENT_TEAM=<TEAMID> -allowProvisioningUpdates archive\n  xcodebuild -exportArchive -archivePath build/Ada.xcarchive -exportPath build/ipa -exportOptionsPlist ExportOptions.plist   # method app-store-connect or release-testing`,
);
console.log(`submit:      cd apps/mobile && eas submit --platform ios --profile ios-production --latest`);
if (args.eas) {
  if (process.exitCode) die("fix the BLOCKERS above before an EAS production build");
  if (!has("eas")) die("eas-cli not installed");
  run(
    "eas",
    [
      "build",
      "--platform",
      "ios",
      "--profile",
      profile,
      "--non-interactive",
      "--no-wait",
      ...(args.submit ? ["--auto-submit"] : []),
    ],
    { cwd: mobile, env },
  );
}
console.log(
  "\nWhat needs the Apple Developer account (not done here): code signing, .ipa / .xcarchive for devices, TestFlight upload. Simulator builds work locally with --simulator.",
);
