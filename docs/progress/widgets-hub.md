# widgets-hub progress (2026-12-02) - DONE, see docs/WIDGETS.md
- [x] API GET /v1/widget/top (+5 tests). [x] iOS WidgetKit target (small/medium/large + lock), design pass via ui-review/ui-polish (sentence-case chips, medium text-first, large spacing), xcodebuild sim BUILD SUCCEEDED, screenshots widget-ios-*.png.
- [x] Android: prebuild --clean + assembleDebug OK; emulator ada_pixel: widget added to home (light/dark screenshots), row tap opens app with ada://story, shortcuts registered. Bugs fixed: module manifest folder, <View> in RemoteViews, MAX_HEIGHT, dark chip colors.
- [x] docs/WIDGETS.md (incl. swipe-left feasibility), DEVIATIONS, biome ignore for generated files. tsc/vitest(mobile 115, api feed 23) green; check:colors OK.
- Unproven: iOS widget on real home screen; Android One-story/Hub widgets on screen, QS tile, ongoing notification, in-app hub route (needs Metro), WorkManager live fetch.
