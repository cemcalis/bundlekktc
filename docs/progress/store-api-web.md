# store-api-web progress (DONE, verified 2026-11-28)
- contract: packages/shared/src/contract/catalog.ts (exported); FeedReason +follow-category/+affinity (+i18n 8 locales)
- data: apps/api/data/catalog/packages.json (18 packages incl. all requested Turkish ones, 16 interest chips, featured sources)
- API: apps/api/src/modules/catalog/** : GET /v1/catalog/{sources,packages,packages/:id,search,suggestions,me}, POST|DELETE packages/:id/follow, POST onboarding. Public readers: ETag + max-age 120 + Vary Accept-Language.
- For You: rank/foryou.ts + feed/foryou.ts (see DEVIATIONS)
- tests: apps/api/test/catalog/{data,catalog,foryou}.test.ts = 21 pass (follow package -> feed reflects it, mutes win, true reasons, diversity, onboarding, /me)
- web: features/catalog/** ; pages icerik-magazasi (+paket/[id]), benim-adam, ilgi-alanlari ; HomeTabs on home. ISR 300s.
- verified: api/shared/web tsc clean for my files; api vitest 932 pass (only games tests fail, not mine); web vitest 99 pass; next build ok; biome clean on my files; check:logical-props ok; check:colors fails only on contract/games.ts (not mine); screenshots 390/1280 light+dark of store, package, onboarding, benim-adam, For You tab (headless Chrome + Browser pane). 
- open: nav/sitemap links (REQUESTS), mobile app screens, per-source multi-category tags.
