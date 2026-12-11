# @ada/mobile

Expo SDK 58 + Expo Router. Foundation for the iOS/Android app. Path alias `@/` = `src/`.

## Run

- `pnpm --filter @ada/mobile start` (dev host for the API is derived automatically; override with `EXPO_PUBLIC_API_URL`, see `.env.example`).
- Checks: `typecheck`, `test` (vitest, pure helpers), `doctor`, `pnpm check:logical-native` (start/end props only, escape hatch comment `ada-allow-physical`).
- Builds: `eas.json` has development / preview / production profiles.

## Layout

- `src/app`: routes. Tabs `(tabs)/index|rehber|kesfet|ara|ben`; stack stubs `story/[ref]`, `article/[ref]`, `service/[kind]`.
- `src/theme`: `useTheme()` returns `{ colors, mode, scheme, setMode, shadow, spacing, radii, textStyle, onImage }`. Modes: system | light | dark | amoled (persisted). `useReducedMotion()`, `useBreakpoint()`/`useLayoutClass()` (two-column feed from 768 pt).
- `src/i18n`: `useI18n()` returns `{ t, locale, isRtl, number, relative, setPreference, needsRestart }`. `t("key", { count })` is ICU-lite; fallback chain locale -> en -> tr. RTL via I18nManager; a restart prompt is shown after a direction change.
- `src/data`: `api` (typed client from @ada/shared), TanStack Query with an AsyncStorage persister, sqlite snapshots (`snapshots`, web falls back to storage), lazy device profile (`ensureDevice`, token in SecureStore), `track()` analytics (rotating id, batched to /v1/events).
  - Reads: `useHomeFeed`, `useStoryList(scope)`, `useStory`, `useArticle`, `useSearch`, `useSuggest`, `useService(kind)`, `useDigest`. Snapshot queries expose `fetchedAt`/`stale` for `StaleBanner`.
  - Personal (optimistic): `useToggleFollow`, `useToggleMute`, `useToggleBookmark`, `useSaved`, `useHistory`, `useRecordHistory`, `usePrefs`.
- `src/components` (barrel `components/index.ts`):
  - Text/layout: `AppText variant color`, `Screen`, `ScreenHeader`, `ScreenTopBar`, `SectionHeader`, `ContentColumn`, `Divider`, `useGutter`.
  - Stories: `StoryCard variant="hero|standard|compact|row|swipe|breaking|sponsored" story`, `StoryList` (FlashList), `Headline` + `OriginalHeadlineToggle`, `AiLabel`, `KeyPoints evidence`, `SourceBadge`.
  - Controls: `PressableScale` (press animation + haptics), `Button`, `Chip`, `Tabs`, `Segmented`, `Sheet`, `useToast()`.
  - States: `Skeleton*`, `EmptyState`, `ErrorState`, `OfflineState`, `OfflineBanner`, `StaleBanner`, `Banner`.
  - Media/widgets: `AdaImage` (placeholder + `CategoryArt` fallback), `WidgetShell`, `Figure`, `DeltaChip`, `MiniPlayerHost`/`useMiniPlayer` (slot above the tab bar).
- Liquid glass + motion (liquid-mobile):
  - `GlassSurface tier="text|icon|image"`, `GlassChip`, `GlassGroup` (iOS 26 morphing), `BlurSource` (Android blur target). Material resolved by `useGlassMode()`: `liquid` (iOS 26 `expo-glass-effect`) | `blur` (`expo-blur`) | `solid` (reduce transparency / high contrast / Android < 12). Alphas and the contrast guarantee live in `src/theme/glass-math.ts` (tested).
  - Chrome: floating glass `AdaTabBar` (morphing capsule), `MiniPlayerBar` (glass), `Sheet` (glass, rubber band, detent haptic), `GlassHeader` + `useScrollY` (condensing; `Screen glassTitle="..."` opts a scroll screen in), `ParallaxHero`, `PullIndicator`, `ThemeReveal`.
  - Motion kit: `src/lib/motion` (`springs`, `rubberBand`, `hapticMap`, `useFirstRenderOnly`, matched-geometry origin), `Ticker`, `SaveButton` (like/save/follow morph), `Reveal` (skeleton to content crossfade).
  - Tab scenes get bottom clearance for the floating bar via `useTabClearance()` (already applied in `Screen` and `StoryList`). Metro file watching is off under `CI=1`: do not set it for device runs.
- Rules: colors only through `useTheme().colors`; never physical left/right; every label via `t()`; honor `useReducedMotion()`.

## Notes

- `ar` dictionary is partial machine text (flagged); tr/en are complete.
- Web export is for preview/screenshots only (`expo export --platform web`).
