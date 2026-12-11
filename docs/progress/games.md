# games (label: games) progress
Status 2026-11-28: DONE.
- API: apps/api/src/modules/games (kelime, esle, bilmece, rng, index) + data/games/{answers,valid}.json, esle-bank.json, build/ scripts. 31 tests in apps/api/test/games (992 API tests pass).
- Shared: packages/shared/src/contract/games.ts (schemas, Turkish helpers, scoring, stats reducer, share text).
- Web: features/games/* + app/[locale]/oyunlar/{,kelime,esle,bilmece}; typecheck, next build, biome, check:colors, logical-props OK; screenshots 390/1280 light+dark taken (scratchpad games/).
- Mobile: features/games/* + app/games/*; Keşfet card (DiscoverScreen, logged); tsc, expo export web OK, Expo-web screenshots (390 light/dark, 768 dark) taken.
- Docs: docs/research/games-wordlist.md, DEVIATIONS, REQUESTS updated.
Open: nav/sitemap links to /oyunlar (REQUESTS), social-card image for share (text only now), no native device run (Expo-web only), answer list 724 (about 2 years).
