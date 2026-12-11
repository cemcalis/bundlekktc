# gaps-web progress (2026-12-02)
Env: API 5921 + next dev 5923 (open via http://localhost:5923, 127.0.0.1 does NOT hydrate in dev), db .tmp/gaps-web/ada.db, scratch scratchpad/gaps-web/{up,down,shot}.sh, pshot.cjs, taps.cjs (tap-target probe).
Skills used: frontend-design, ui-review (more after UI work: ui-polish, design-critique, accessibility-review, ux-copy, verification, code-review).
## Done (web)
- [x] G07 rem type scale: scripts/sync-tokens.mjs converts --ada-type-* px -> rem with raised floors (13/14/16); text-[Npx] -> rem classes; @theme text-xs 13px
- [x] G08 floors: no UI text < 13px (caption/overline/label-sm 13, body-sm 14, body 16)
- [x] G09 tap targets 44px: Chip/Button sm/Segmented/footer/Region/Weather/Logo/Breadcrumbs/Toast + `ada-hit` utility (pseudo-element 44px) for pills/switches
- [x] G11 phone bottom TabBar (components/shell/TabBar.tsx, styles/readable.css), FX strip hidden on phones, language button moved to Ayarlar on phones
- [x] G33 density Kartlar/Liste (features/home/density.ts + DensityToggle, cookie ada-density + pre-paint script)
- [x] G12 Rehber answer-first hub (pharmacy name/address + Ara + Yol tarifi, weather/prayer/FX numbers, 112 call)
- [x] G21/G22 story action bar on phones (Dinle, WhatsApp, Kaydet, Yazi boyutu) + root text size cookie ada-text
- [x] G24/G25/G49 web push: pictured iPhone install steps, permission help in plain words, prefs (breaking/digest/district/per day/quiet hours)
- [x] G19 (web copy), G40 district question, G20 partial (Liste density)
- [x] api/admin: GET /v1/admin/freshness + Dashboard "Haber akisi" card (G32 silent sources, G37 photo coverage, G18 ingest lag); tests api/test/admin/freshness.test.ts (6)
- [x] tests web/test/gaps-web.test.ts (20); docs: bundle-user-gaps section 10, PARITY open gap 8, DEVIATIONS gaps-web
## Verified 2026-12-02 (fresh runs)
tsc all packages exit 0; vitest shared 152, mobile 126, web 154, api 1073 pass; check:colors + logical props OK; pnpm build exit 0; pnpm smoke 86/86; biome: no errors in owned files (7 remaining errors are ingest/TranslationBox/lazy-client/easy.css of other roles).
## Not done
G23 newsletter, G36, G39, G43; G18 push leg; "Son guncelleme" feed header; 200 % root text on phone header; engineering:code-review not run; no VoiceOver/real device.
