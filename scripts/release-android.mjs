#!/usr/bin/env node
/**
 * Local Android release build (no EAS account needed): expo prebuild -> gradle assembleRelease / bundleRelease.
 *
 *   node scripts/release-android.mjs                       # preview variant, APK + AAB, arm64, debug keystore
 *   node scripts/release-android.mjs --variant production  # store ids (no .preview suffix)
 *   node scripts/release-android.mjs --target apk --all-abis --clean
 *   node scripts/release-android.mjs --check               # print the toolchain + resolved config, build nothing
 *
 * Signing: with no ADA_KEYSTORE_FILE the artifacts are signed with the generated DEBUG keystore. That is fine for
 * emulators and sideloading, and Google Play REJECTS it. For Play, create an upload keystore (docs/RELEASE-ANDROID.md
 * section 4) and export ADA_KEYSTORE_FILE, ADA_KEYSTORE_PASSWORD, ADA_KEY_ALIAS, ADA_KEY_PASSWORD.
 * Version: ADA_VERSION (marketing), ADA_ANDROID_VERSION_CODE (integer, must grow with every Play upload).
 * Output: dist-release/android/*.apk|*.aab + SHA256SUMS.txt
 */
import fs from "node:fs";
import path from "node:path";
import {
  androidEnv,
  capture,
  die,
  latestBuildTool,
  log,
  mobile,
  parseArgs,
  root,
  run,
  sha256,
} from "./release-lib.mjs";

const args = parseArgs(process.argv.slice(2), {
  "all-abis": "bool",
  clean: "bool",
  check: "bool",
  "skip-prebuild": "bool",
});
const variant = args.variant ?? "preview";
if (!["development", "preview", "production"].includes(variant))
  die(`--variant must be development|preview|production`);
const target = args.target ?? "both";
if (!["apk", "aab", "both"].includes(target)) die("--target must be apk|aab|both");
const abis = args["all-abis"] ? "armeabi-v7a,arm64-v8a,x86,x86_64" : (args.abis ?? "arm64-v8a");

const tc = androidEnv();
const env = {
  ...tc,
  APP_VARIANT: variant,
  EXPO_NO_TELEMETRY: "1",
  CI: "1",
  NODE_ENV: "production",
  ADA_ANDROID_VERSION_CODE: process.env.ADA_ANDROID_VERSION_CODE ?? "1",
};
const keystore = process.env.ADA_KEYSTORE_FILE;

log("Toolchain");
const java = capture("java", ["-version"], { env: tc });
console.log(java.out.split("\n")[0]);
if (!java.ok)
  die("Java 17 not found. Install: brew install openjdk@17 (scripts/env.sh documents the paths).");
if (!fs.existsSync(path.join(tc.ANDROID_HOME, "platforms")))
  die(`Android SDK not found at ${tc.ANDROID_HOME}`);
console.log(
  `variant=${variant} target=${target} abis=${abis} signing=${keystore ? "release keystore" : "DEBUG keystore (test only)"}`,
);
if (keystore && !fs.existsSync(keystore)) die(`ADA_KEYSTORE_FILE does not exist: ${keystore}`);
if (keystore && !(process.env.ADA_KEYSTORE_PASSWORD && process.env.ADA_KEY_ALIAS)) {
  die(
    "ADA_KEYSTORE_PASSWORD and ADA_KEY_ALIAS are required with ADA_KEYSTORE_FILE (ADA_KEY_PASSWORD defaults to the store password).",
  );
}
if (variant === "production") {
  const placeholder = [];
  if (!process.env.ADA_ANDROID_PACKAGE && !process.env.ADA_BUNDLE_ID)
    placeholder.push("package name is still the brand.ts placeholder");
  if (!process.env.EXPO_PUBLIC_API_URL)
    placeholder.push("EXPO_PUBLIC_API_URL unset (app falls back to the placeholder API host)");
  if (!keystore) placeholder.push("no release keystore: Google Play will reject this build");
  if (placeholder.length) console.log(`PRODUCTION WARNINGS:\n- ${placeholder.join("\n- ")}`);
}
if (args.check) process.exit(0);

const androidDir = path.join(mobile, "android");
if (!args["skip-prebuild"] || !fs.existsSync(androidDir)) {
  log("expo prebuild (android)");
  run(
    "pnpm",
    ["exec", "expo", "prebuild", "--platform", "android", "--no-install", ...(args.clean ? ["--clean"] : [])],
    {
      cwd: mobile,
      env,
    },
  );
}

if (keystore) {
  log("Wiring the release keystore into android/app/build.gradle");
  const gp = path.join(androidDir, "app/build.gradle");
  let g = fs.readFileSync(gp, "utf8");
  if (!g.includes("ADA_RELEASE_SIGNING")) {
    const block = `    signingConfigs {
        // ADA_RELEASE_SIGNING (injected by scripts/release-android.mjs; values come from environment variables)
        release {
            storeFile file(System.getenv("ADA_KEYSTORE_FILE"))
            storePassword System.getenv("ADA_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ADA_KEY_ALIAS")
            keyPassword System.getenv("ADA_KEY_PASSWORD") ?: System.getenv("ADA_KEYSTORE_PASSWORD")
        }
`;
    g = g.replace("    signingConfigs {\n", block);
    g = g.replace(
      /(release \{\s*\n(?:\s*\/\/[^\n]*\n)*\s*)signingConfig signingConfigs\.debug/,
      "$1signingConfig signingConfigs.release",
    );
    fs.writeFileSync(gp, g);
  }
  if (!fs.readFileSync(gp, "utf8").includes("signingConfigs.release"))
    die("Could not patch signing config (template changed?)");
}

const gradle = path.join(androidDir, "gradlew");
const tasks = [];
if (target !== "aab") tasks.push("assembleRelease");
if (target !== "apk") tasks.push("bundleRelease");
log(`gradle ${tasks.join(" ")}`);
run(gradle, [...tasks, `-PreactNativeArchitectures=${abis}`, "--no-daemon", "--console=plain"], {
  cwd: androidDir,
  env,
});

log("Collecting artifacts");
const out = path.join(root, "dist-release/android");
fs.mkdirSync(out, { recursive: true });
const cfg = JSON.parse(
  capture("pnpm", ["exec", "expo", "config", "--json", "--type", "public"], { cwd: mobile, env }).out.replace(
    /^[^{]*/,
    "",
  ),
);
const tag = `${cfg.slug}-${variant}-${cfg.version}-${cfg.android.versionCode}${keystore ? "" : "-debugsigned"}`;
const found = [];
const apk = path.join(androidDir, "app/build/outputs/apk/release/app-release.apk");
const aab = path.join(androidDir, "app/build/outputs/bundle/release/app-release.aab");
if (target !== "aab" && fs.existsSync(apk)) found.push([apk, path.join(out, `${tag}.apk`)]);
if (target !== "apk" && fs.existsSync(aab)) found.push([aab, path.join(out, `${tag}.aab`)]);
if (!found.length) die("gradle finished but no artifact was found");
const sums = [];
for (const [from, to] of found) {
  fs.copyFileSync(from, to);
  sums.push(`${sha256(to)}  ${path.basename(to)}`);
  console.log(`${to} (${(fs.statSync(to).size / 1048576).toFixed(1)} MB)`);
}
fs.writeFileSync(path.join(out, "SHA256SUMS.txt"), `${sums.join("\n")}\n`);

const bt = latestBuildTool(tc.ANDROID_HOME);
const apkOut = found.find(([, t]) => t.endsWith(".apk"))?.[1];
if (bt && apkOut) {
  log("Verify APK");
  const v = capture(path.join(bt, "apksigner"), ["verify", "--verbose", "--print-certs", apkOut], {
    env: tc,
  });
  console.log(v.out.split("\n").slice(0, 6).join("\n"));
  const b = capture(path.join(bt, "aapt2"), ["dump", "badging", apkOut], { env: tc });
  console.log(
    b.out
      .split("\n")
      .filter((l) => /^(package|launchable-activity|sdkVersion|targetSdkVersion)/.test(l))
      .join("\n"),
  );
}
console.log(`\nDone. Install on a device/emulator:  adb install -r "${apkOut ?? out}"`);
if (!keystore)
  console.log(
    "NOTE: signed with the debug keystore. Not uploadable to Google Play (docs/RELEASE-ANDROID.md section 4).",
  );
