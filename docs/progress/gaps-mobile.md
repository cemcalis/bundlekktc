# gaps-mobile progress (2026-12-02)
Scratch: scratchpad/gaps-mobile (api 5941, web export 5942, mshot.cjs), .tmp/gaps-mobile (ada.db, iOS DerivedData dd, sim ada-gaps-mobile).
- [x] Rehber PharmacyAnswer (G12), titleCase + tests
- [x] Story StoryActionBar + useSpeech (G21, G22), header trimmed
- [x] Feed FeedControls: sort + density (G33, G38); hub author/source mute (G38)
- [x] Header icons -> Kesfet shortcuts, feed top reordered (hero first, Bugun after), copy pass (G19), invite row (G39)
- [x] Bug: useRefetchOnReconnect endless refetch fixed
- [x] Skills used: frontend-design, ui-review, ux-copy, accessibility-review (ui-polish, design-critique, verification at the end)
- [x] iOS simulator proof (Release build of this tree, iPhone 18 Pro, iOS 27.2, QaRemote route helper; shots ios-1/ios-rehber/ios-story2, chk-feed/chk-story) and Android emulator ada_pixel build + shots (and-0..5); all stopped, sim deleted.
- [x] Final gate 2026-12-02: tsc 0, vitest 126/126, biome src+test clean (repo-wide biome only flags assets/brand/AppIcon.icon/icon.json format, not mine), check:colors OK, check:logical-native 250 files OK, expo export ios/android/web exit 0.
- [x] Skills used: ui-polish, design-critique, verification-before-completion (accessibility/ux-copy/ui-review earlier).
- Critique: Rehber answer card and floating bottom bars read well. Open issues: (1) Story hero status bar time renders dark on the blue hero on iOS 27.2 Release even though HeroStatusBar sets light; root cause not found (also visible in docs/design/samples/ios-story-light.png), needs a device/native debug pass; (2) feed top stacks 3 banners (offline, election notice, breaking) before the hero when all are active: not mine to collapse (notices are other agents'); (3) offline banner shown in the sim because the sandbox has no internet reachability.
- Not verified: touch gestures (no input tool granted), VoiceOver/TalkBack, physical device.
Status table of gap ids: docs/research/bundle-user-gaps.md section 9.
