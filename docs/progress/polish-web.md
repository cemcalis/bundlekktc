# polish-web progress (label polish-web) - DONE 2026-12-02
Env: API 5731 + prod web 5732 (distDir .next-pw, removed), db .tmp/polish-web/ada.db (seed:demo, 150 stories); scripts in scratchpad polish-web/ (shoot.mjs CDP, sheet.mjs). All servers stopped.
Skills used: frontend-design, ui-review, design-critique, accessibility-review, ui-polish, ux-copy, ui-compare (no UXKIN tools connected: compared against conventions and docs/research only, no real examples opened), verification-before-completion. engineering:code-review not run (no risky logic changed).

## Findings (top) -> fixes
- [x] Duplicate "Seçim dönemi: Seçim dönemi:" banner -> deduped, slimmer.
- [x] First screen on 390 was chrome (banner, header, district card, tabs, toolbar) with no story -> district prompt compact + moved below leads (also fixed CLS 0.128), tighter gaps; lead story and highlight carousel now visible.
- [x] Card meta crowded (source, time, count pill, AI pill + info, Kısa özet) wrapping to 3 rows -> one-line meta, one pill.
- [x] Hero caption boxed glass -> scrim; breaking card heavy red border -> red start edge.
- [x] ALL-CAPS tracked kickers/labels (hard for elderly, template tell) -> sentence case.
- [x] Footer: 1000 px tall single-column lists at 1280 -> 3 columns.
- [x] Admin: caps stat labels, dashed empty boxes, 34-row job list stretching 3 cards -> sentence case, solid empty box, collapsed list.
- [x] Search field had a ring inside the ring -> outline fix.
- [x] Kisa breaking chip lowercase after global change -> `.ada-caps`.

## Not done / honest gaps
- Story page 390: breadcrumb wraps to two rows and the source list appears twice (comparison + "Haber sayfası" list); not touched (content structure).
- Hero images are the seeded gradients, not photos; real-photo look not judged.
- Games/Ben/onboarding/legal/Rehber/store only reviewed in screenshots (light 390 baseline, dark 390 after), few changes beyond the global label/footer ones. Admin Push Studio only lightly changed (global label style).
- No real-device or keyboard-only pass; no screen reader pass.

## Verification (fresh, this tree)
tsc exit 0; vitest web 155 passed (23 files); biome clean on touched paths (repo has pre-existing errors in games/*, TranslationBox, easy.css, lazy-client); check:colors OK; check-logical-props OK; contrast 220 pairs 0 failing; `next build` OK; smoke 86/86; Lighthouse mobile (simulated default, prod build, local): home 1.00 (LCP 1.0 s, CLS 0, TBT 60 ms), story 1.00 (CLS 0).
