# Release: iOS (independent of web and Android)

Same codebase (`apps/mobile`, Expo), own pipeline: own bundle id, own `buildNumber`, own EAS profiles (`ios-preview`, `ios-production`), own workflow (`.github/workflows/release-ios.yml`).

## 0. What is verified locally and what needs the Apple account

Verified on the dev Mac (Xcode 27.2, iOS 27.2 simulator runtime, CocoaPods 1.17 from `brew install cocoapods`, no sudo): `expo prebuild --platform ios`, `pod install`, `xcodebuild` **Debug** and **Release** for the iOS Simulator (Release embeds the Hermes bundle, about 95 MB `.app`), launch, and screenshots on iPhone and iPad (`docs/design/samples/ios-*.png`, see `docs/progress/ios-native.md`).

```sh
# Local Release .app for the simulator (generated apps/mobile/ios is gitignored)
EXPO_PUBLIC_API_URL=http://localhost:<api-port> pnpm release:ios -- --profile development --simulator --skip-export
# output: .tmp/releases/ios-sim/Build/Products/Release-iphonesimulator/<Name>.app
xcrun simctl boot <udid> && xcrun simctl install <udid> <path-to>.app && xcrun simctl launch <udid> <bundle-id>
```
Debug runs against Metro: `npx expo start --port <p>` then `xcrun simctl spawn <udid> defaults write <bundle-id> RCT_jsLocation localhost:<p>` before launching (the generated project does not bake `RCT_METRO_PORT`). Simulator reaches the host API on `localhost` (ATS `NSAllowsLocalNetworking` is set by the Expo template).

Needs the **paid Apple Developer account** (not possible here): code signing, a device `.ipa` / `.xcarchive`, TestFlight/App Store upload, push (APNs key), universal links (Team ID). Two ways to get a signed build:
- EAS cloud (section 3), no Mac needed.
- Local archive on a Mac with your signing certificate: `cd apps/mobile && APP_VARIANT=production npx expo prebuild --platform ios --clean && cd ios && pod install`, then `xcodebuild -workspace <Name>.xcworkspace -scheme <Name> -configuration Release -destination 'generic/platform=iOS' -archivePath build/Ada.xcarchive DEVELOPMENT_TEAM=<TEAMID> -allowProvisioningUpdates archive` and `xcodebuild -exportArchive -archivePath build/Ada.xcarchive -exportPath build/ipa -exportOptionsPlist ExportOptions.plist` (method `app-store-connect`), then upload with Transporter or `xcrun altool`/`eas submit`.

QA helper: bundles built with `EXPO_PUBLIC_QA=1` include `src/lib/QaRemote.tsx`, which navigates to the route written in `<app Documents>/qa-route.txt` (simulator screenshots without tap injection). Never set it for store builds.

## 1. Accounts and costs

| Need | Cost |
| --- | --- |
| Apple Developer Program (individual or organisation; an organisation needs a D-U-N-S number) | 99 USD per year |
| Expo account + EAS Build (free tier has a monthly build quota and queue; Production plan removes the queue) | free to about 19-99 USD per month |
| Domain with HTTPS (universal links, privacy URL): see RELEASE-WEB.md | about 12 USD per year |
| A Mac with Xcode (optional, only for local builds / simulator) | hardware |

## 2. Identifiers first (permanent)

```sh
pnpm rename-brand "<Final Name>" --domain <domain> --bundle-id com.<company>.<app> --slug <slug>
# or only for iOS: ADA_IOS_BUNDLE_ID=com.<company>.<app>
```
Preview builds append `.preview` and are named "<Name> (test)" so they install next to the store build; development builds use `.dev`.
Versions: `ADA_VERSION` (marketing, shared with Android) and `ADA_IOS_BUILD_NUMBER`. On EAS, `appVersionSource: remote` + `autoIncrement` manage the build number for you.

## 3. Commands

```sh
pnpm release:ios -- --check                        # toolchain + config + privacy-label consistency, nothing built
pnpm release:ios                                   # + JS export (Hermes) for ios-preview
pnpm release:ios -- --profile ios-production       # blocks if ids/URLs are still placeholders

# One-time EAS setup
npm i -g eas-cli && eas login && cd apps/mobile && eas init     # put the project id in EAS env EXPO_PUBLIC_EAS_PROJECT_ID
eas env:create --name EXPO_PUBLIC_API_URL --value https://api.<domain> --environment production --visibility plaintext
eas env:create --name EXPO_PUBLIC_SITE_URL --value https://<domain> --environment production --visibility plaintext

# Test build for registered devices (ad hoc): needs the paid Apple account
eas device:create
eas build --platform ios --profile ios-preview

# Store build + TestFlight
eas build --platform ios --profile ios-production
eas submit --platform ios --profile ios-production --latest
# or both: pnpm release:ios -- --profile ios-production --eas --submit
```
Before the first submit: create the app in App Store Connect (name, bundle id, SKU), put its numeric id in `apps/mobile/eas.json` `submit.ios-production.ios.ascAppId` and your Team ID in `appleTeamId` (also `APPLE_TEAM_ID` in `deploy/.env.production` for the universal-links file). Push: `eas credentials` creates the APNs key; set `ADA_PUSH_ENABLED=true` on the server.
GitHub Actions: workflow `Release iOS` (secret `EXPO_TOKEN`).

## 4. Universal links

Server: `APPLE_TEAM_ID`, `IOS_BUNDLE_ID` in `deploy/.env.production`, restart Caddy, then `curl -sI https://<domain>/.well-known/apple-app-site-association` must be 200 `application/json` without redirects. Reinstall the app after the file goes live (Apple reads it at install). The app config declares `applinks:<domain>`.

## 5. App Privacy answers (App Store Connect) and privacy manifest

Source: `apps/mobile/store/privacy-ios.json`, mirrored in `app.config.ts` `ios.privacyManifests` (the release script fails production if they disagree).
- Data used to track you: **None** (`NSPrivacyTracking=false`, no tracking domains).
- Collected: **Identifiers > Device ID** (anonymous profile key, push token): not linked to identity, not tracking, App Functionality. **Usage Data > Product Interaction**: not linked, not tracking, Analytics.
- Not collected: contact info, location, health, financial, contacts, browsing history, purchases, diagnostics (no crash SDK).
- Required-reason APIs declared: UserDefaults, FileTimestamp, SystemBootTime, DiskSpace.
- Export compliance: `ITSAppUsesNonExemptEncryption=false` (HTTPS only).
- Privacy Policy URL: `https://<domain>/gizlilik`. Support/contact URL: `https://<domain>/kunye` (imprint with the contact address).
- Review notes: no accounts, nothing to sign in to; data deletion at Settings > Privacy > Delete my data; "Ask the news" sends the typed text to the server and the AI provider only after in-app consent.

## 6. Review checklist (App Review guidelines that matter for a news aggregator)

- Listing text and screenshots (`apps/mobile/store/listing.{tr,en}.json`, RELEASE.md section 6): 6.9-inch and 6.5-inch iPhone sets, light and dark first two scenes; no competitor names.
- 4.2 minimum functionality: native navigation, offline cache, push, widgets of value; not a web wrapper.
- 5.2 / news content: sources credited, link out to originals, report/takedown path visible (docs/CONTENT-POLICY.md).
- User-generated content: none public, so no moderation requirement; the report form exists.
- Push permission asked in context, not at first launch.
- Age rating: 12+ or 4+ per the questionnaire (news, no user chat, no ads); no "Made for kids".
- Placeholder check: bundle id, domain, ascAppId, Team ID replaced; `pnpm release:ios -- --profile ios-production` exits 0.
- Test on a real device: push, deep link, share, VoiceOver, Dynamic Type, Arabic/Persian RTL, dark mode, offline start (never verified on hardware).

## 7. Rollout and rollback

TestFlight internal group first, then external beta (needs Beta App Review), then submit for review with "manual release". Phased release for 7 days is recommended. Rollback: Apple cannot revert a binary; pull the version from sale or submit the previous code as a higher build number (`git checkout <tag>` then build again). Server-side behavior is controlled from the API, so most fixes do not need a binary.

## iOS: API URL behaviour (verified by unit tests and an `expo export --platform web` run without the variable)

`EXPO_PUBLIC_API_URL` should always be set for preview and production builds (see the `eas env:create` line above). If it is missing: development builds derive the LAN host from Metro (Android emulator 10.0.2.2); a deployed web export falls back to same-origin `/api`; a store build shows a clear bilingual "API URL is not configured" screen instead of failing every request. Logic: `apps/mobile/src/lib/api-url.ts` (`resolveApiConfig`).
