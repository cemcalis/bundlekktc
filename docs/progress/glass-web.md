# glass-web progress (label glass-web) - DONE 2026-11-30
Env used: API 5611 behind an image-faker proxy 5601 (demo images 404 offline), next dev 5602 (distDir .next-glass), prod build .next-glassprod on 5603, db .tmp/glass-web/ada.db. Stop with the pids in .tmp/glass-web/*.pid (all stopped at the end).

- [x] 1 tokens: `glass`, `motion.webSpring`, `motion.reveal` in tokens.ts; `src/spring.ts` (`springEasing` -> CSS `linear()`); build-css emits `--ada-glass-*`, `--ada-spring-*`, `--ada-reveal-*`; contrast.mjs 220 pairs, 0 failing
- [x] 2 css: apps/web/src/styles/glass.css (imported in globals.css): glass family, fallbacks, card, panel/scrim, liquid pill, sheen, header condense, reveal/parallax/stagger/progress, ticker, orbit, crossfade, view transitions; ada-press/ada-lift now spring
- [x] 3 lib/motion: reduced, spring (animateSpring), useLiquidIndicator, useRubberBand, useFlip, theme-transition, MotionRoot
- [x] 4 ui/shell/story components: Tabs (liquid), LiquidNav, Segmented, Chip (+/check), Button, IconButton, Overlay (glass sheet/dialog/popover), WidgetCard, NumberTicker, Crossfade, AiOrbit, NewItemsPill, PlusCheckIcon, StoryCard (hero glass caption + parallax + VT, standard glass chips + VT), SiteHeader (condensing glass), ThemeSwitcher (circular reveal), RegionSwitcher, footer, banners
- [x] 5 surfaces: home, Story (VT hero, glass summary, progress), Kisa (glass sheet), store/rehber/search/games/settings via `.ada-card` swap (41 files), digest player, admin calm
- [x] 6 verify (see below)
- [x] 7 docs: DESIGN.md section 12, DEVIATIONS.md "glass-web", samples docs/design/samples/glass-web-*.png (36)

## Verification (honest)
- tsc clean, vitest web 111 passed (incl. test/spring.test.ts), check:colors OK, check-logical-props OK, contrast 220 pairs 0 failing, biome clean on my paths (remaining repo errors are other agents' files: api ingest, mobile Glass.tsx, DigestPlayer pre-existing hooks, TranslationBox), next build OK (log shows `Company.about.emailMissing` MISSING_MESSAGE from another agent's CompanyPage).
- Behaviour probe (headless Chrome, CDP): liquid pill 1 animation, first movement 82 ms after press, spring overshoot then settle; theme circular reveal class applied and `data-theme=dark` set; route click produced view-transition pseudo animations (card -> Story morph); header pinned at -72/-56 after scroll; under `prefers-reduced-motion`: 0 pill animations, no theme VT.
- Frame timing (rAF deltas, headless, software raster): 1280 no throttle p95 16.8 ms in pill/theme/morph/scroll, 0 frames >34 ms; 390 with CPU 4x throttle p95 16.8 ms, scroll 0 frames >20 ms, one 83-100 ms frame at the route change (React render), pill 1 frame >34 ms. Files: scratchpad probe-*.json (numbers copied into DESIGN 12.3 / here).
- Fallbacks: emulated `prefers-contrast: more` + reduced transparency -> solid cards, strong borders, no wash (screenshots viewed, 390/1280 light+dark).
- Lighthouse mobile (simulated, prod build, local): see "Lighthouse" below.

## Lighthouse
Machine load average was 50-450 during runs (other agents), so absolute numbers are pessimistic: the pre-glass build (.next-qa) scored 0.92 on /gizlilik and 0.85 on home in the same environment (QA had reported 99). CLS was 0 on home, story, rehber, 0.001 on kisa. First regression found: pills measured inside the hydration commit (forced layout, +85 ms styleLayout); fixed (initial placement via ResizeObserver, hidden twin skipped). A/B result: see end of file.

## Leftovers / notes for others
- features/search SearchBox input and several feature inputs still use border-strong outlined fields (kept by design).
- `NewItemsPill`, `Crossfade`, `NumberTicker` (used in FxStrip), `useRubberBand` (LinkTabs only) are primitives; wiring a live "yeni haberler" source is left to a feature owner.
- Suggest `<link rel="preconnect">` to the API/image origin in the locale layout (LCP images are cross-origin; not my file).
- Mobile app has its own Glass.tsx (liquid-mobile agent); the web tokens (`glass`, `motion.webSpring`) are additive and unused there.

## Lighthouse A/B result (simulated mobile, prod builds, alternating runs, same machine)
- /gizlilik: pre-glass build 0.87 / 0.87 / 0.87 (LCP ~4.0 s) vs glass build 0.89 / 0.89 / 0.88 (LCP 3.7-3.9 s).
- home: pre-glass 0.85 / 0.85 vs glass 0.90 / 0.84. CLS 0 in all runs.
- Conclusion: no performance regression vs the previous build; the absolute >= 90 target for home is not reachable in this loaded environment even for the previous build (hydration dominates the simulated LCP), so it is NOT verified; one glass run reached 0.90. styleLayout is +40 ms (more selectors/pseudo-elements), offset elsewhere.
- Servers stopped (5601 proxy, 5602 dev, 5603 prod, 5604 old build, 5611 API).

## Resume pass 2026-11-30 (after load dropped to ~4)
- Re-verified: tsc clean, vitest web 111 passed, check:colors OK, logical-props OK, contrast 220/0, biome clean on owned paths, next build OK (same other-agent MISSING_MESSAGE log: Company.about/advertise.emailMissing in CompanyPage).
- Lighthouse mobile, fresh prod build, low machine load. Simulated (default): home 0.85/0.85 (LCP 4.3 s), story 0.89/0.89, CLS 0, TBT <40 ms. Observed LCP in the trace is 190 ms; the simulate gap is a Lantern artefact of hydration (same floor for static /gizlilik 0.89, and the pre-glass build).
- Lighthouse with real DevTools throttling (4x CPU, 1.6 Mbps): home 0.98 (LCP 1.9 s, CLS 0, TBT 33), story 0.98 (1.86 s), /kisa 0.98 (CLS 0.0013), /icerik-magazasi 0.98. So the >= 90 target is met under applied throttling; NOT met under the simulated default.
- Header nav already links store (/icerik-magazasi, /benim-adam), games (/oyunlar) via CategoryNav. All servers stopped (5601/5603/5611).
