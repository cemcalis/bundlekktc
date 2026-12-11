# growth (retention: accounts + prompts + widget guides), resumable log
Started 2026-12-08. Update after each milestone.
## Plan
1. shared: contract/accounts.ts, growth/prompts.ts (+tests), events prompt_* (+ prop keys variant/placement)
2. api: modules/accounts (tables, otp, mail, sessions, merge, export/delete, oauth jwks, passkeys, admin count) + tests
3. web: features/growth (prompts hooks, cards, banner, sheet, /ayarlar/widget + hesap), messages growth ns
4. mobile: features/growth (onboarding step, reader sheet, settings)
5. docs/GROWTH.md, WIDGETS.md section, DEVIATIONS; verify (tsc, vitest, biome, colors, smoke), screenshots, e2e script
## Done
(nothing yet)
- [2026-12-08 04:07] API accounts DONE: modules/accounts (tables, otp+mail smtp/dev/memory, sessions, merge via hidden home device, passkeys+cbor, apple/google jwks, export/delete, admin stats), profile/feed/push read via dataOwnerId; 27 tests in apps/api/test/accounts green. shared contract/accounts.ts + growth/prompts.ts (+tests) exist from earlier run.
- [2026-12-08 04:35] WEB DONE: features/growth (prompts, slot/banner/sheet/note, install guide, /ayarlar/widget with live previews, /ayarlar/hesap), mounted in AppShell/StoryGrid/HomePage/HubView/StoryPage; unit tests green; screenshots (footer banner dark 1280, widget page, save sheet light 390).
- [2026-12-08 04:35] MOBILE code DONE: apps/mobile/src/features/growth (entries/strings tr+en, store, session (SecureStore), GrowthHost, WidgetHowTo animated, WidgetGuideScreen, AccountScreen, StoryGrowthHint), routes /account + /widget-guide, Settings rows, onboarding "extras" step, value-moment emits (follow/save/push). tsc + vitest (154) green. TODO: iOS simulator screenshots, e2e script, docs.
- [2026-12-08 05:00] VERIFIED on iOS sim: widget guide, account screen, story-widget banner, save sheet ("Bu haberi kaybetme"), onboarding step 4 (light). e2e script `apps/api/src/cli/growth-e2e.ts` ALL PASS. docs/GROWTH.md, WIDGETS.md section, DEVIATIONS.md written. Remaining: final gates, stop Metro/API/web.
