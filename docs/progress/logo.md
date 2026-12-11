# logo (brand-and-logo-designer) - progress

ALL DONE 2026-12-01. Mark "Nabız Dalgası" (dome + pulse swell). Rules + decision + kit map: docs/BRAND.md. Proof: docs/design/logo/contact-sheet.png, concepts/{before,concept-1..4,overview}.png.

- [x] critique of old mark (concepts/before.png); 4 directions explored + chosen (concepts/build-concepts.mjs)
- [x] scripts/build-brand-assets.mjs rewritten: symbol, outlined wordmark (kerning table), lockups, iOS (opaque + dark + tinted + AppIcon.icon), Android (adaptive/mono/notification/play), web (svg/ico/png/maskable), splash, OG/social, email, print, contact sheet, sync into web/mobile/api/shared
- [x] packages/shared/src/brand-logo.ts generated (geometry + brandLogoLayout), exported from @ada/shared
- [x] components: apps/web/src/components/brand/Logo.tsx (header + footer wired), apps/mobile/src/components/brand/Logo.tsx (feed header wired, AnimatedLogoMark)
- [x] social cards: apps/api/src/modules/social/brand-mark.ts + brandBar uses generated lockup (32 samples re-rendered and reviewed)
- [x] app.config.ts: ios.icon = assets/brand/AppIcon.icon (actool-validated); web public files incl. missing og-default.png + brand/logo.png
- [x] tests: scripts/build-brand-assets.test.ts, packages/shared/test/brand-logo.test.ts; DEVIATIONS logged

Resume: nothing pending. Not verified: device/EAS install, native Logo on device, CMYK, trademark search.

Re-verified 2026-12-02: build-brand-assets clean (74 files, synced 31), check:colors OK, biome clean on owned paths, brand vitest 6+3 pass, pnpm -r typecheck all green. seo:lint needs a running web server (not run; web build not repeated).
