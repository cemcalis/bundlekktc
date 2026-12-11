# mobile-qa (round 9): iOS simulator pass + Android check

Date 2026-12-07. Everything below was driven on a simulator with real taps/swipes (iOS Simulator control tool) or the QA remote driver (`src/lib/QaRemote.tsx`, `EXPO_PUBLIC_QA=1` builds only) and looked at as screenshots. Screenshots: `.tmp/mobile-qa/shots/` (`r2-*`, `r3-*`, `se-*`, `and-*`, contact sheets `sheet-*.png`).

## Environment
- Sim `ada-mobile-qa` (iPhone 18 Pro, iOS 27.2); SE-class `ada-mobile-qa-se` (iPhone SE 3rd gen, 375 pt) driven only through simctl + QA driver (the control tool had no user grant for it). Both left shut down / booted as found (main stays booted).
- API: `.tmp/mobile-qa/api-start.sh`, port 5681, DB copy `.tmp/mobile-qa/ada.db` (enrich150 copy, article timestamps shifted +5d3h so "today" has content, see `shift-note.txt`), `ADA_LLM_PROVIDER=extractive`, push disabled.
- App: Debug `Adadev` + Metro 8090 for fixing; Release `Adadev` (`.tmp/mobile-qa/ddr`, arm64 simulator) for timing/widgets. Android: `gradlew :app:assembleDebug` + AVD `ada_pixel` (not `bundle_play`), Metro 8090 via `adb reverse`, then emulator killed.
- Helpers: `sh.sh` (screenshot), `q.sh` / `qa.sh` (route/press/input/dump on iOS / Android), `sheet` + `multi.sh` (contact sheets), `ttfc.py` (start timing).

## Fixed this round (found by driving, then re-checked)
| # | Found | Fix |
|---|---|---|
| 1 | iOS keychain keeps the device token across uninstall; server answered 401 so save, follow, history, push registration all failed ("Islem tamamlanamadi") forever | `data/api.ts` + `data/device.ts`: on 401 for an authorized call forget the token, register once, retry (test `test/device-recover.test.ts`); log showed 401 -> `POST /v1/devices` 201 -> save 200 |
| 2 | Onboarding push step: permission granted but token step failed/hung (simulator, offline) printed "izin verilmedi" and the button spun forever | `push.ts` 10 s timeout on the Expo token call; distinct `ob.notifFailed` text; onboarding continues. Checked on Debug: grant -> home in ~13 s |
| 3 | Onboarding progress bar ran edge to edge | gutter padding |
| 4 | Story bar label "Kaydedildi" wrapped to "Kaydedild/i" | label "Kayıtlı" |
| 5 | Briefing "not ready" (404) cached 10 min, screen stayed empty after the server had it | `staleTime` 30 s for an empty answer |
| 6 | Story page blank forever when API is down and story not cached (paused first fetch: not loading, not error) | `StoryPageBody`: no data and not fetching -> `ErrorState` with retry (driven: "Haberler yüklenemedi / Tekrar dene") |
| 7 | Kısa card: photo `cover`-filled the whole card (landscape photo zoomed ~3.5x, faces cut to the eyes), hard dark band from a reversed scrim, summary and "AI özeti" clipped under the action row; on SE only 2 text lines visible | photo only in the top band, scrim reversed to a top fade, 5 body lines (3 on screens < 720 pt), band 26 % on small phones. Checked on iPhone 18 Pro, SE (Release) and Android |
| 8 | Tap targets: AI label 36 pt, briefing chapter segments 42 pt | `hitSlop` (AiLabel 44, segments 46). QA dump audit: no other pressable below 44 pt including slop; native Switches are the iOS standard 63x28 pt control |
| 9 | Search empty-state button "Haberlere Sor'a sor" | "Haberlere Sor'u dene" |
| 10 | Push deep link `ada://gunun-ozeti` / `/gunun-ozeti` was not mapped | `route.ts` |
| 11 | API boot took ~2 min on a real-size DB (per-story query planned as a scan of all visible articles) | `modules/seo/policy.ts` `CROSS JOIN` (2 s now; logged in DEVIATIONS) |

## Screen table
| Screen | State | Shot | Verdict |
|---|---|---|---|
| Onboarding 1-3, iOS notification prompt | light, tr, fresh install | r3-onb1..3, r3-perm | ok after 2, 3 |
| Home feed | light/dark, tab Gündem, resume shelf, markets strip, breaking banner, cards with/without photo | r2-home2b, r2-home3, r2-tab1, r2-dark-home | ok |
| Story reader, pager swipe | light/dark, Kolay | r2-story1..3, r2-dark-story, r2-kolay-story | ok (swipe moves to next story) |
| Save / share sheet (card preview) / speak | | r2-s7, r2-share, r2-speak | ok after 1, 4 |
| Günün Özeti | play, pause, next, 1.25x, progress, light/dark/Kolay/SE | r2-brief4..6, r2-dark-brief, r2-kolay-brief, se-brief | ok after 5, 8 |
| Search | Turkish query with diacritics (ğ ı ş), chips, empty state, recent searches | r2-search1..6 | ok after 9; error state seen only by code (SearchScreen has `ErrorState`) |
| Saved, history, following, inbox (5 seeded rows, unread dots, breaking/digest icons) | | sheet-A, r2-inbox2 | ok |
| Ben / settings (text size, headline kind, region, district, quiet hours, sound, daily cap, Kolay mod) | light, large type | sheet-B, r2-ben4/5 | ok |
| Rehber, Haber Merkezi, Keşfet, Store, Games, Ask, legacy Digest | | sheet-B, sheet-N | ok |
| Kısa | | r2-kisa2/3, se-kisa2, and-kisa | fixed (7) |
| Kolay mod | home, ben, briefing, story (4 tabs, 56 pt targets, big Dinle) | sheet-D, sheet-E | ok |
| Dark mode | home, story, briefing, search | sheet-F | ok |
| Accessibility Dynamic Type XXXL (system) | home, story, briefing, ben | sheet-G | readable, nothing clipped; text scales to the app's cap (~1.3x), larger sizes are served by Kolay mod |
| SE (375 pt) | home, briefing, ben, Kısa, story, store | sheet-H, sheet-J, sheet-M | ok after 7 |
| Offline (API stopped) | home keeps cached cards, briefing keeps cached, story not cached | sheet-K, r2-off-story3 | ok after 6 |
| Push: foreground banner, background banner, tap opens story, long-press shows Kaydet/Paylaş, Kaydet works in background (`PUT bookmarks` 200), app icon badge = unread (5) | `xcrun simctl push` | r2-push-fg, r2-push-bg, r2-push-actions, r2-push-open2 | ok. Tapping the foreground banner once did not navigate (not reproduced, tap may have landed on the status area) |
| Widgets (iOS) | placed from the long-press gallery (Ada listed, 7 pages): small, medium, large on the home screen, real data from the local API, light + dark, tap on a row opens the story | r2-w4, r2-w9, r2-w10, sheet-W | ok. The first placement showed "Haberler yüklenemedi": the old appex had the placeholder API host baked in; after rebuild it fetched 127.0.0.1:5681 |
| Android (AVD ada_pixel, Metro 8090) | onboarding, home (breaking, hero, briefing card, markets), story, briefing, Ben, Kısa; an earlier Headlines widget is on the launcher | and-home, sheet-and2 | ok |

## Measured
- Release build, iPhone 18 Pro simulator on an M4, cold start with warm persisted cache (`ttfc.py`, screenshots every ~0.38 s): splash until ~2.0 s, first content ~2.5 s, hero photo and cards complete ~3.4 s. Simulator number: not a device figure.
- Scroll smoothness: not measured (no JS frame-drop log was collected); scrolling the home feed and swiping the pager looked smooth in the live panel but that is not a measurement.
- API boot 120 s -> 2 s (fix 11).

## Not done / honest limits
- VoiceOver/TalkBack were not run. Audit by props: every pressable in the fiber tree has an accessibility label or visible text (QA `dump`, 10 screens, 0 unlabeled).
- Lock Screen widgets, Markets/Briefing widgets and StandBy were not placed on the simulator (small, medium, large Top news were). Android widgets were not re-driven this round.
- iOS real push delivery, real token, haptics, lock-screen audio controls (briefing background audio): not testable on the simulator.
- Search error state and pull-to-refresh/infinite scroll were checked by code and a stuck pull spinner was seen once while offline (the refresh timeout is 15 s); not reproduced after reconnect.
- The legacy `/digest` screen still exists next to Günün Özeti (Rehber and Ben link to it, push `/ozet` maps to it): two audio digests; its first headline shows summary text. Product decision, not changed.
- Some stories show category "Dünya" for Cyprus politics (classification, not mobile).
