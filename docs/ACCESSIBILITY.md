# Accessibility and Kolay mod (senior mode)

Goal: a 75-year-old reads and uses Ada without help. Baseline for every screen: AA contrast (220 pairs tested), solid fallback for reduce-transparency / high contrast, reduced motion respected, logical (RTL-safe) CSS and native props, labels on every icon button. Kolay mod raises the bar.

## Kolay mod, one switch
Offered in onboarding as "Yazıları büyüt, ekranı sadeleştir"; own settings under Ayarlar. Web cookie `ada-easy` (`1:scale:contrast:read`, read by a static pre-paint script, no flash); mobile AsyncStorage `ada.senior` (ThemeProvider). Pure maths with tests: `apps/web/src/features/settings/easy-mode.ts`, `apps/mobile/src/theme/senior.ts`.

| Rule | Web | Mobile |
|---|---|---|
| Text 1.25 / 1.5 / 1.75x | root font-size + every `.ada-t-*` role, headlines scale at 60 % of the step | `AppText` scale x OS font scale, total capped at 2.2x design size (200 % Dynamic Type never breaks) |
| Contrast | AAA ink (7:1 body, both themes, asserted in `test/easy-mode.test.ts`) | AAA palette (`senior.test.ts`) |
| Targets | 56 px min on buttons, tabs, inputs, nav links | 56 pt (`seniorTapTarget`) |
| Navigation | 4 labelled tabs (Ana sayfa, Rehber, Ara, Ayarlar), big "Geri" bar on inner pages, no breadcrumbs | same 4 tabs, header Geri button |
| No hidden gestures | highlights carousel becomes a list of 3, FX strip, filter button and "Benim Ada'm" tab hidden | highlights = 2 big cards, widgets strip hidden, tabs = Akış / Sana özel / Konular |
| Motion | all animation/transition off, no parallax, no glass blur | reduced motion forced |
| One column | grids collapse | StoryList 1 column |
| Read aloud | big "Dinle" button (Web Speech API) | `expo-speech` button |
| Plain Turkish | `easy-copy.ts` (tr + en, other locales fall back to en) | `senior-strings.ts` |

Page gutter equals `1rem` in this mode so Tailwind `-mx-4` bleeds never overflow at any scale (verified at 1.25x and 1.75x, 390 px: scrollWidth 390).

## Checks that ran (2026-12-02)
- Automated DOM audit (Puppeteer, 390 px): 0 unnamed controls, 0 running animations, lang set, one h1, no horizontal overflow on home / story / settings / search at 1.25x and 1.75x. Controls under 56 px: only decorative card links (stretched-link anchors) and the focus-only skip link.
- Small fixed-px labels (12/13 px) get a 14 px floor in Kolay mod.
- Not done: real VoiceOver / TalkBack / NVDA passes, real iPhone Dynamic Type 200 % (simulated through scale caps only), Web Speech voice quality on real devices.
