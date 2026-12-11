# simple-fast progress (2026-12-01)
Scratch: .tmp/simple-fast (ada.db copy of web-perf), scratchpad simple-fast/. Ports: API 5811, web 5813, h2 5815/5816.
Lighthouse: ~/.npm/_npx/0f94ee7615faf582/node_modules/.bin/lighthouse
## Milestones
- [x] baseline web build + LH home (simulate): 0.84/0.86/0.86 (LCP 4.2-4.4 s), JS 260 kB gz, doc 67 kB gz (flight 43 kB), fonts 85 kB. Lab: scratchpad/simple-fast/{up.sh,lh.sh,sum.py}, web dist .next-sf-base
- [x] senior mode core mobile: theme/senior.ts + test/senior.test.ts (18 tests), ThemeProvider holds senior prefs (ada.senior)
- [x] senior mode core web: features/settings/easy-mode.ts (+easy-copy, easy-store, EasyModeSettings), styles/easy.css, components/shell/{EasyMount,EasyChrome}.tsx, components/story/ReadAloudButton.tsx; web test/easy-mode.test.ts (16 tests: cookie roundtrip, prepaint script parity, AAA contrast of the CSS mixes light+dark); web vitest 129 pass
- [x] mobile senior UI: AppText/Pressable/TabBar edits (logged), EasyMode.tsx, ReadAloud.tsx (+Story hook), senior-strings.ts, onboarding rewritten (3 steps) with InterestChips; tsc clean; NOT yet seen in simulator
- [x] web UI wired: layout (init script + css import), AppShell (EasyMount), SettingsPanel, StoryPage (ReadAloud), HomePage (WelcomeMount, HomeShelvesMount, caught-up links); [ ] visual review light/dark 390
- [x] onboarding mobile (3 steps: lang+Kolay mod, 3-5 interest chips, notifications plain text; region/district defaults) ; [ ] web
- [x] web perf (2026-12-02): hero slide `sizes` 86vw (-50 kB), slides 2+ fetchPriority low, client message paths trimmed (src/lib/client-messages.ts, doc 69->64.6 kB gz). LH home under HTTP/2 + simulate: 0.90,0.91,0.91,0.91 (before 0.84-0.86 H1 / 0.89-0.91 H2 earlier tweaks only); Story/Kisa 0.93, Rehber 1.0. Lab: scratchpad/simple-fast/{up,rebuild,lh2,pshot.cjs,h2.cjs}. Easy mode web fixes: carousel -> list, strip hidden, gutter=1rem (no overflow at 1.25-1.75), back bar replaces header on inner pages
- [ ] mobile feed perf (cache last feed, prefetch)
- [x] retention mobile: features/feed/Retention.tsx + brief-math.ts (TodayCard, ContinueShelf+saved reminder, ForYouShelf, CaughtUp via StoryList endFooter); related stories + search suggestions already existed; tests test/retention.test.ts (mobile vitest 112 pass); [ ] web retention
- [x] mobile feed perf: usePrefetchAhead + prefetch-plan test; senior feed/onboarding polish (rows, sample notification, 2 tabs + Konular); skills used: frontend-design, ui-review, ui-polish, accessibility-review, ux-copy, design-critique, verification, code-review
- [x] docs (ACCESSIBILITY, PERFORMANCE, DEVIATIONS); verify: tsc all green, vitest web 134 / mobile 117, check:colors + logical props OK, smoke 86/86, biome clean on own files
- [ ] not done: simulator cold-start measurement, real-device senior mode, web Kolay-mod welcome card redesign
