# Release: Android (independent of web and iOS)

Same codebase (`apps/mobile`, Expo), own pipeline: own package name, own `versionCode`, own EAS profiles (`android-preview`, `android-production`), own workflow (`.github/workflows/release-android.yml`), and a LOCAL gradle path that needs no Expo account.

## 1. Accounts and costs

| Need | Cost |
| --- | --- |
| Google Play Console developer account (identity verification; new personal accounts must run a closed test with 12+ testers for 14 days before production access) | 25 USD one-time |
| Firebase project (free) for FCM push: `google-services.json` + service account | free |
| Expo/EAS account (only for the cloud path) | free tier to about 19-99 USD per month |
| Domain with HTTPS (app links, privacy URL): see RELEASE-WEB.md | about 12 USD per year |

## 2. Identifiers and versions (permanent: the package name cannot change after upload)

```sh
pnpm rename-brand "<Final Name>" --domain <domain> --bundle-id com.<company>.<app> --slug <slug>   # or ADA_ANDROID_PACKAGE=...
```
`ADA_VERSION` = user-visible version (shared with iOS). `ADA_ANDROID_VERSION_CODE` = integer that MUST grow with every Play upload (local path). On EAS `appVersionSource: remote` + `autoIncrement` handle it. Preview builds use package `<id>.preview` and the name "<Name> (test)".

## 3. Local build (no accounts): APK + AAB

Toolchain (already on this machine, see `scripts/env.sh`): JDK 17, Android SDK 36 (build-tools 36/37), NDK, Gradle via the generated wrapper.
```sh
pnpm release:android -- --check                       # toolchain + signing mode, builds nothing
pnpm release:android                                  # preview variant, arm64 only, APK + AAB, debug keystore  (about 5-10 min cold)
pnpm release:android -- --variant production --all-abis --clean
pnpm release:android -- --target apk                  # APK only
# output: dist-release/android/<slug>-<variant>-<version>-<versionCode>[-debugsigned].apk|aab + SHA256SUMS.txt
```
What it does: `expo prebuild --platform android` (generates the gitignored `apps/mobile/android/`), optional keystore wiring, `gradlew assembleRelease bundleRelease` (Hermes, R8 minify), copies artifacts, runs `apksigner verify` and prints the manifest summary.

Run on the emulator (headless, as used for verification):
```sh
source scripts/env.sh
emulator -avd ada_pixel -no-window -no-audio -no-snapshot -gpu swiftshader_indirect &
adb wait-for-device && adb install -r dist-release/android/*.apk
adb shell monkey -p <package> -c android.intent.category.LAUNCHER 1
adb exec-out screencap -p > shot.png
adb emu kill
```

## 4. Release keystore (needed for Google Play)

The artifacts are signed with the **debug** keystore unless you provide an upload key. Play rejects debug-signed bundles. Create the key ONCE and back it up in two places (password manager + offline copy); with Play App Signing a lost upload key can be reset by Google support, a lost key without Play App Signing means you can never update the app.
```sh
source scripts/env.sh
keytool -genkeypair -v -storetype PKCS12 -keystore ~/ada-upload.keystore -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000
export ADA_KEYSTORE_FILE=$HOME/ada-upload.keystore ADA_KEYSTORE_PASSWORD=... ADA_KEY_ALIAS=upload ADA_KEY_PASSWORD=...
pnpm release:android -- --variant production --all-abis
```
Never commit the keystore or passwords. CI: store `base64 < ada-upload.keystore` as secret `ANDROID_KEYSTORE_BASE64` plus `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` (workflow `Release Android`, path `local-gradle`). Enroll in Play App Signing when creating the app (default for new apps).

## 5. EAS cloud path and Play submission

```sh
npm i -g eas-cli && eas login && cd apps/mobile && eas init
eas env:create --name EXPO_PUBLIC_API_URL --value https://api.<domain> --environment production --visibility plaintext
eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment production   # FCM v1
eas build --platform android --profile android-preview        # APK for testers
eas build --platform android --profile android-production     # AAB, EAS manages the upload key unless you upload yours (eas credentials)
eas submit --platform android --profile android-production --latest
```
Play submit needs a service account JSON at `apps/mobile/secrets/play-service-account.json` (gitignored folder, never commit) with release permission. **The first AAB must be uploaded manually in the Play Console** (API limitation); `eas submit` works afterwards. Default track: `internal`, status `draft`; promote in the console.
Without EAS you can upload the locally built, release-signed `.aab` in the Play Console by hand.

## 6. Data safety, permissions, policy answers

Source: `apps/mobile/store/data-safety-android.json`.
- Permissions in the manifest: `INTERNET`, `POST_NOTIFICATIONS` (runtime prompt, only when the user enables push), `VIBRATE`. Camera, microphone, storage, location, phone state and overlay are blocked in `app.config.ts` (`blockedPermissions`).
- Data safety: collects yes, shares no. Collected: Device or other IDs (optional, app functionality), App interactions and in-app search history (analytics, anonymous), other user-generated content (Ask-the-news and reports, optional, after consent). Encrypted in transit: yes (cleartext only in development builds). Deletion: in-app (Settings > Privacy) and web `https://<domain>/gizlilik`.
- Content rating questionnaire: news, no user chat, no ads: Everyone/3+. Target audience 13+ (not Families).
- News app declaration (App content > News apps), ads: none, government app: no, financial features: none, health: none.
- Privacy policy URL: `https://<domain>/gizlilik`. Contact: `https://<domain>/kunye`.

## 7. App links

`ANDROID_PACKAGE` and `ANDROID_SHA256_FINGERPRINT` (Play Console > App integrity > App signing key certificate, NOT the upload key) in `deploy/.env.production`, restart Caddy, then `curl -s https://<domain>/.well-known/assetlinks.json`. Check `adb shell pm get-app-links <package>` shows `verified`. Debug-signed local builds will not verify (different fingerprint): expected.

## 8. Review checklist

- Package name and domain are no longer placeholders; `versionCode` greater than the last upload; target SDK meets the current Play requirement (Expo SDK 58 default).
- Store listing (`store/listing.{tr,en}.json`): short description 80 chars, full description, 512x512 icon, 1024x500 feature graphic, 2-8 phone screenshots (light and dark), 7-inch/10-inch tablet shots recommended.
- Test on a real Android 13+ device: push permission prompt, app link, share sheet, TalkBack, Arabic/Persian RTL, dark mode, offline start, predictive back (never verified on hardware).
- Closed test with 12+ testers for 14 days if the developer account is a new personal one.
- Pre-launch report in Play Console reviewed (crashes, accessibility).

## 9. Rollout and rollback

Internal track, then closed, then production with staged rollout (5%, 20%, 50%, 100%). Rollback: halt the rollout in the console and ship the previous code with a HIGHER `versionCode` (Play never accepts a lower one). Server-side fixes need no binary.

## 10. Found and fixed by the emulator run

The first release APK crashed at launch (`TypeError: undefined is not a function` in `resolveApiUrl`): `app.config.ts` emitted `extra.apiUrl: null`, which the embedded Android config serialised as `{}`; that is truthy and not a string. Fixed by omitting the key when unset. Lesson: always run the release APK, not only `expo export`.

## Android: API URL behaviour (verified by unit tests and an `expo export --platform web` run without the variable)

`EXPO_PUBLIC_API_URL` should always be set for preview and production builds (see the `eas env:create` line above). If it is missing: development builds derive the LAN host from Metro (Android emulator 10.0.2.2); a deployed web export falls back to same-origin `/api`; a store build shows a clear bilingual "API URL is not configured" screen instead of failing every request. Logic: `apps/mobile/src/lib/api-url.ts` (`resolveApiConfig`).
