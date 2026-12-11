# Brand and logo system

Status 2026-12-01. Owner: brand-and-logo-designer. Source: `scripts/build-brand-assets.mjs`. Proof: `docs/design/logo/contact-sheet.png`.
"Ada" is a working name. The system is **name-agnostic**: the symbol has no letters, the wordmark is generated from `brand.name`, and `pnpm rename-brand` rebuilds everything (section 9).

## 1. Decision

**Mark: "Nabız Dalgası" (pulse swell).** An island dome pierced by one sea swell that is also a heartbeat. It is the tagline ("Adanın nabzı, cebinde") drawn as one image: island (dome), sea (the line), pulse (the swell's crest and trough).

| | |
|---|---|
| Shapes | 2: a dome (filled) and one stroked swell. A constant 16-unit gap (22 at small sizes) separates them where the swell enters the dome. |
| Colors | dome = `brandSoftText` (light `#07485C`, dark `#A9E2EC`), swell = `accent` (light `#E58A1F`, dark `#F2A541`), wordmark = `text1`. On sea tiles: pure white dome + amber swell. Icon, splash and social backgrounds are sea `#0A5F78`, pure white or pure black (round 10: no sand/cream anywhere). |
| Single colour | Works: the gap alone separates the shapes (mono ink, white, black). |
| Wordmark | `brand.name`, Fraunces 700, tracking -0.012 em, hand-tuned pair kerning, outlined to paths. Baseline sits on the swell's baseline. |

## 2. Critique of the previous logo (honest)

See `docs/design/logo/concepts/before.png`.

- Three parts that never touch (dome, wavy line, sun dot). No single idea, falls apart below 60 px.
- Reads as a generic sunrise or weather glyph. Nothing says pulse, news or notification.
- The wave was a freehand squiggle and the sun ring a 9-unit hairline; both vanish at app-icon sizes. At 16 px the favicon was a blue square with a white blob.
- Gradient tile plus ripples is the "default app icon" look. Mono lost the ring. Glyph sat off-centre in the tile.

## 3. Four directions explored and the choice

Sheets: `docs/design/logo/concepts/concept-1..4.png` (`overview.png` shows all four). Regenerate with `node docs/design/logo/concepts/build-concepts.mjs`.

1. **Kıyı / contour rings.** Topographic ripples around an abstract island. Rejected: reads as a water drop or eye, three rings die at 16 px, an organic blob outline cannot be made crisp by hand.
2. **Ada silueti / island silhouette + pulse cut.** Rounded-polygon island with a heartbeat knock-out. Rejected twice over: it reads as a hand, a boot or a frying pan, and a recognisable island map is politically loaded for a KKTC news brand (DESIGN.md already says no map; we keep that). The "Cyprus-shape-aware" instruction is honoured as *abstraction*: no coastline, no flag, no border claim.
3. **Yansıma / dome over water lines.** Half sun with headline-like bars. Rejected: clean and bold but it is the stock sunset glyph.
4. **Nabız Dalgası / island + swell. CHOSEN.** One idea, two shapes, an interlock that looks crafted, survives mono, and has a small-size cut for 16 px. Its risk is reading as an "activity" glyph; the dome, the soft asymmetric swell (not a triangular ECG spike) and amber answer that.

## 4. Construction

Design space 512. Symbol bounding box 454 x 347 (x 29..483, y 152..499).

- Dome: `M60 352C60 232 144 152 256 152C368 152 452 232 452 352Z` (wide, slightly shouldered, flat base; a flatter dome read as a telephone handset and was rejected).
- Swell: `M48 424H160C196 424 200 296 236 296C272 296 272 480 308 480C340 480 340 424 372 424H464`, stroke 38, round caps and joins. Crest at x 236 (off-centre on purpose), trough at x 308.
- Gap: the dome is masked by the swell stroked at `38 + 2 x 16 = 70`.
- **Optical size** (rendered size <= 32 px): stroke 58, gap 22. Use `mark-small.svg`, the favicons and the `small` prop of the Logo components.
- iOS icon: glyph 64% of the canvas width, flat sea background, no gradient. Android adaptive: glyph scaled 1.06 so its bounding box stays inside the 66 dp safe circle.

## 5. Wordmark

- Fraunces 700 (the UI headline face), tracking -0.012 em, converted to outlines with opentype.js, so no font is needed at runtime and no SVG contains the name as text.
- Kerning = the font's GPOS pairs plus an optical correction table (`PAIRS` in the script, 1/1000 em). Tuned on "Ada" (A-d opened by 8, d-a by 4) and pre-tuned for common capitals (AV, AT, Ta, Yo, LT, PA ...). If the new name shows an ugly pair, add it to `PAIRS` and rebuild.
- Horizontal lockup: symbol at full height, wordmark cap height = 60% of symbol height, baseline on the swell baseline (y 424), gap = 64 units. Stacked: wordmark cap height = 50% of symbol height, centred below.
- Long names work (the lockup widens, height is fixed). Tested with a long name in `scripts/build-brand-assets.test.ts`.

## 6. Usage rules

| Rule | Value |
|---|---|
| Clear space | 1/4 of the symbol height on all sides (about the dome-to-swell distance). |
| Minimum size | Symbol 16 px (small optical size up to 32 px), horizontal lockup 88 px wide, stacked 56 px wide. |
| Backgrounds | Colour logo on white, sea or pure black surfaces only. On photos use the mono white version over a scrim; never the colour mark on busy areas. |
| Light / dark | Components follow the theme through tokens. Files: `*-on-dark` for dark surfaces, plain for light. |
| Single colour | `mono-dark` (ink), `mono-light` (white), print `1color-black` / `1color-white`. |

**Do:** use the generated files or the `LogoMark` / `LogoLockup` components; keep the gap; use the small optical size under 32 px; place the mark centred on its own tile for icons.
**Don't:** recolour the swell red (red is reserved for breaking news), rotate or skew, add gradients, shadows, outlines or glow, redraw the wordmark in live text, separate the dome from the swell, place the swell above the dome, animate the colour, put the colour mark on photos, use the old sun-dot mark anywhere.

## 7. Kit (all generated into `design/brand/`, synced by the script)

| Need | Files | Destination |
|---|---|---|
| Symbol | `mark.svg`, `mark-on-light.svg`, `mark-mono-{dark,light}.svg`, `mark-small.svg`, `mark-tile.svg` | `apps/web/public/brand/`, `apps/api/data/social/mark-tile.svg` |
| Wordmark | `wordmark-{ink,white}.svg` | |
| Lockups | `lockup-horizontal[-on-dark\|-mono-dark\|-mono-light].svg`, `lockup-stacked[...]` | `apps/web/public/brand/lockup*.svg`, social `lockup-{ink,white}.svg` |
| iOS | `png/app-icon-1024.png` (opaque RGB, no alpha), `app-icon-dark-1024.png`, `app-icon-tinted-1024.png`, `ios/AppIcon.icon` (iOS 26 Icon Composer package: flat sea fill + foreground layer with glass), `ios/layer-{foreground,background}-1024.png` | `apps/mobile/assets/images/icon*.png`, `apps/mobile/assets/brand/AppIcon.icon` (wired as `ios.icon`) |
| Android | adaptive foreground / background / monochrome (themed icon) 1024, `notification-icon-96.png` (white glyph, transparent, heavy optical size), `android/play-store-512.png` | `apps/mobile/assets/images/adaptive-*.png`, `notification-icon.png` |
| Web | `favicon.svg`, `favicon.ico` (16/32/48), `favicon-{16,32,48}.png`, `apple-touch-icon` 180 (opaque), `icon-{192,512}.png`, `maskable-{192,512}.png` | `apps/web/public/` (manifest.ts and layout metadata already reference these names) |
| Splash | `splash-mark-on-{light,dark}.svg/png` (glyph only, transparent) | `apps/mobile/assets/images/splash-*.png` over token backgrounds |
| OG / social | `png/og-default-1200x630.png`, avatar 1080, WhatsApp channel 640, Facebook cover 1640x624 | `apps/web/public/og-default.png` (JSON-LD `OG_DEFAULT_PATH`), `apps/web/public/brand/logo.png` (`LOGO_PATH`) |
| Email | `email/logo-light@2x.png`, `logo-dark@2x.png` (240 px wide in HTML), `mark-96.png` | |
| Print | `print/lockup-1color-{black,white}.svg`, `mark-1color-*.svg` (pure black/white vector). CMYK: convert with the printer's ICC profile; no CMYK values are specified here. | |
| In-app | generated geometry `packages/shared/src/brand-logo.ts`; components `apps/web/src/components/brand/Logo.tsx` (`LogoMark`, `LogoLockup`, `BrandLogo`), `apps/mobile/src/components/brand/Logo.tsx` (`LogoMark`, `LogoLockup`, `AnimatedLogoMark`) | web header + footer, mobile feed header |
| Social cards | `apps/api/src/modules/social/brand-mark.ts` loads the generated lockup; `brandBar` in `templates.ts` uses it | |

Colors in the script come from `@ada/tokens` (`palette.sea/neutral/amber`, `colors.light.text1`); the only literals are pure white/black for mono and tinted variants. The generated TS contains geometry only (no hex); components take colors from CSS variables (web) or `useTheme().colors` (native), so `check:colors` stays green.

## 8. Motion

The entrance mark (`animated` on web, `AnimatedLogoMark` on native): the dome rises 10% while fading in (700 ms), the swell sweeps in from 60% width (800 ms, 140 ms delay). Transform and opacity only. Web wraps the keyframes in `prefers-reduced-motion: no-preference`; native renders the finished mark immediately when reduced motion is on. Use it for the splash handoff, onboarding and empty-state loaders, not in the sticky header.

## 9. How `pnpm rename-brand` regenerates the kit

1. `rename-brand` rewrites `packages/shared/src/brand.ts` (`name`, `tagline_tr`, `domain`).
2. It runs `node scripts/build-brand-assets.mjs`, which reads those fields, outlines the new wordmark, rebuilds `design/brand/**`, rewrites `packages/shared/src/brand-logo.ts` (so the web and native components change with no code edit), re-renders the contact sheet, and syncs the web, mobile and social-card files in the table above.
3. `rename-brand`'s own copy step then copies the same files again (idempotent).
4. Manual: skim `docs/design/logo/contact-sheet.png` for a bad kerning pair (add to `PAIRS`), and re-submit the store icon. Run `node scripts/build-brand-assets.mjs --no-sync` to build into `design/brand/` only, or `ADA_BRAND_NAME="Test" ADA_BRAND_OUT=/tmp/kit node scripts/build-brand-assets.mjs` to preview a candidate name without touching the repo.

## 10. Verified and not verified

Verified (ran): build script clean (also with a long name), icons rendered and reviewed at 1024 / 120 / 87 / 60 / 40 / 29 / favicon 16 / 32 / 48 on light, dark, sea and photo-like backgrounds, adaptive icon under circle and squircle masks with the safe circle, notification icon at 96 / 24 / 16, 32 social cards re-rendered with the new lockup, web components rendered in headless Chrome in light and dark, `AppIcon.icon` compiled with Xcode's `actool` (produced `Assets.car` and fallback PNGs), unit tests (`scripts/build-brand-assets.test.ts`, `packages/shared/test/brand-logo.test.ts`).

Not verified: a real device or simulator install of the icon, a full EAS/Xcode build with `ios.icon`, the native Logo components rendered on a device (typechecked, geometry shared with the web components), Android themed-icon tint on a device, store-review acceptance, CMYK proofing, a trademark search for the final name.
