# web-rest progress
- API for dev: .tmp/web-rest/ada.db copy, port 5701 (pid .tmp/web-rest/api.pid); web dev/start on 5702
- deps added to apps/web: marked, qrcode-generator
- plan: lib/profile + analytics, perf fix (ImageWithFallback avg colour), rehber, ozet, profile pages, legal (build-time md->json), forms, seo handlers, pwa, share, lint
- rehber (8 pages), ozet + TTS player done; next: profile pages, legal, forms, seo handlers, pwa, share, perf
- profile pages (kaydedilenler/takip/ayarlar/haberlere-sor w/ consent), ProfileProvider in layout, Save/Follow buttons, ShareButton via /stories/:ref/share done; next: legal, publisher form, corrections, bot, seo handlers, pwa, perf
- legal pages (build-time md->json), publisher form, duzeltmeler, bot, seo handlers (robots/sitemaps+pages.xml/feed/ads/.well-known/sw/offline.html/manifest), QR banner, perf fix (avg colour) written; next: tests, build, lint, shots, lighthouse, seo-lint
- lighthouse (mobile): home perf100 a11y98 bp96 seo100 (was 84; LCP1.1s TBT20ms CLS0); /rehber/nobetci-eczane 100/100/100/100. vitest 89 pass, typecheck/build/colors/logical-props/biome clean for my files
- DONE. final: lighthouse mobile home 100/98/96/100 (LCP1.0s TBT20 CLS0), rehber/hava-durumu 100/100/100/100; seo-lint 0 errors (20-40 pages); vitest 89 pass; build ok; colors/logical-props ok; biome clean on my files. Screenshots: scratchpad/web-rest (390/1280, light+dark).
- Not done / notes: card-level SaveButton (only Story/Article pages), onboarding sheet skipped (settings covers prefs), no web push, ozet pages not in pages.xml, bookmark-state hydrates first 50 only, TTS/install prompt/QR card/service worker verified by code+build only (not in a real browser session), outbound link hosts in features/rehber/links.ts unverified.
