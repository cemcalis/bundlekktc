# Social card system

Server-rendered branded images for Instagram, Facebook and WhatsApp. Working prototype: `docs/design/social-card-prototype/` (satori 0.63 + @resvg/resvg-js). It becomes the base of the production social module. 32 rendered samples live in `docs/design/samples/` (`card-*`, `digest-*`). All colors, fonts and icons come from `@ada/tokens` (no hard-coded palette); the brand name comes from `brand` (never typed into a template).

Run: `cd docs/design/social-card-prototype && pnpm install && node render.mjs [outDir] [nameFilter]`. Env: `ADA_ROOT` (repo root), `ADA_TOKENS` (tokens.ts path), `ADA_CARD_DEPS` (dir with node_modules), `ADA_BRAND_NAME`.

## Formats and geometry (px, exact; the code constants are the spec)

| Format | Size | Use | Layout |
|---|---|---|---|
| Story | 1080 x 1920 | IG/FB Story, WhatsApp Status | dark: full-bleed art + scrim; light: art on top, white sheet (radius 64) below |
| Portrait | 1080 x 1350 | IG/FB feed post, carousel slide | padding 56; brand bar y 56; image y 148, 968 x 600, radius 36; text below; footer pinned 56 from bottom |
| Square | 1080 x 1080 | IG/FB/WhatsApp share | padding 48; brand bar y 44; image y 120, 984 x 336, radius 32; headline; footer pinned 44 from bottom |
| OG | 1200 x 630 | `og:image`, X/Facebook link preview | text column left (padding 56), image right 436 x 534 at 48 px inset, radius 36 |

Instagram Story safe zones: **top 250 px and bottom 340 px carry no key content** (profile bar, reply bar). Brand bar sits at y 272, content block ends at y 1580. The zones are filled with background art only. Left/right padding 64.

## Variants

1. **Standard** (`story|portrait|square|og` x dark|light): category pill, headline, 2-3 line AI summary, `Kaynak: {source} · {time} · {n} kaynak`, short link, "AI özeti" label.
2. **BREAKING** ("SON DAKİKA"): the only template that uses the red token. Full-width red band (story y 268, h 124; other formats top, h 84-104) with pulse dot, `SON DAKİKA` (Manrope 700, tracking 0.14em) and time. No summary. Pulse rings (2 px, 20% to 5% red) radiate from the dot. Story headline is bottom-anchored (ends y 1450), portrait/square anchored above the footer. Never auto-posted for obituaries/crime involving private people (CONTENT-POLICY).
3. **Daily digest carousel** (portrait x 7): cover (title 116 px, date, 5 numbered headlines, "Kaydır" pill), 5 story slides (progress segments at top, `n / 5`), CTA slide (QR 340 px, channels, tagline). Dark full set, light cover/slide/CTA samples.
4. **Services card** (story and portrait): weather (4 cities), FX + gold (price down uses terracotta, not red), duty pharmacies (3 districts), source note + "Son kontrol {hh:mm}", link, QR on portrait only.
5. **Category-colored** (no-image template): category gradient + pattern + large Lucide icon in the corner, on-color headline.
6. **No-image fallback** inside any standard card: same gradient + pattern + centered icon (8 patterns: ripples, stripes, price line, diagonals, circuit, waves, dots, meridians).

## Typography on cards (Fraunces for headlines, Manrope for UI; static WOFF via `@fontsource`)

satori cannot fall back between same-name fonts, so the Latin-Ext subset (İ ğ Ğ ş Ş ₺) is registered as `"<Family> Ext"` and every style uses `fontFamily: "Fraunces, Fraunces Ext"`. Verified: İıĞğŞşÇçÖöÜü ₺ render in every sample.

| Format | Headline (Fraunces 700) max/min px | max lines | Summary (Manrope 400) | Meta |
|---|---|---|---|---|
| Story | 88 / 56 | 5 (box 520) | 34 px, 3 lines | 28 px |
| Portrait | 66 / 46 | 4 (box 280) | 30 px, 2 lines | 26 px |
| Square | 60 / 42 | 3 (box 210) | 28 px, 2 lines | 24 px |
| OG | 56 / 38 | 5 (box 300) | none | 22 px |
| Breaking story / portrait / square / og | 112 / 68, 86 / 56, 76 / 50, 60 / 40 | 6 / 5 / 5 / 4 | none | 28 / 28 / 28 / 22 |

**Auto-fit rules** (`src/fit.mjs`): measure with the real font files (advance widths + kerning, tracking included) -> greedy word wrap at the column width -> take the largest size (step 2 px) with `lines <= maxLines` and `lines * size * lineHeight <= maxH` -> **balance** the lines by binary-searching the narrowest measure that keeps the same line count (no one-word last line) -> if even the minimum size overflows, clamp to maxLines and end with a typographic ellipsis `…` after dropping trailing words (never mid-word, trailing punctuation removed). Lines are rendered one div per line, so output is deterministic. Line height 1.05-1.08, tracking -0.012em. Use `toLocaleUpperCase('tr-TR')` for caps.

## Attribution, links, QR

- Source credit is always visible: `Kaynak: {source}` (bold name) + time + source count. Photos carry a pill `Görsel: {source}` (20-22 px, 62% dark scrim) bottom-left of the image (story: top-right at y 272). Typographic-only cards (no publisher image) need no credit.
- Short link `{domain}/s/{shortId}` with a link icon, Manrope 700 26-28 px in the brand color, placed in the footer (story: under the source line). It is the tracked UTM short link from the social engine.
- "AI özeti" chip (sparkles + label) appears whenever AI text is shown.
- **QR** only on the digest CTA slide (340 px, white tile, quiet zone 2 modules) and the portrait services card (128 px). Not on single stories/feed cards: a viewer on the same phone cannot scan it; the story link sticker/CTA does the job.
- Brand bar: 48-60 px tile mark + wordmark (Fraunces 700). The mark comes from `design/brand/mark-tile.svg`.

## Image handling

Production photo slot = the proxied, allowlisted publisher thumbnail (`images.social` policy in CONTENT-POLICY: typographic cards by default for sources without social permission). Crop with `sharp` to the slot size with the focal point (`fx`, `fy` in 0..1, default 0.5/0.4 for faces and horizons), then pass a PNG data URI to `<img width height>`. Never stretch; story art is cropped to 1080 x max(1240, textTop + 240) and the rest is scrim/background. The prototype uses original vector scenes (`src/art.mjs`) instead of stock photos; `photo(scene, w, h, {fx, fy})` has the same signature as the production cropper. Images below 600 px wide fall back to the category fallback.

## Light and dark

`theme('light'|'dark')` maps tokens: bg/surface/text1-3/brand/border/category tones. Dark is the default for Story (more premium on a phone) and breaking; light is used for portrait/OG variety. Category pills use `fill/on` tokens, so contrast holds in both themes (checked by `packages/design-tokens/scripts/contrast.mjs`). Text over photos always sits on a scrim (>= 0.78 opacity under the headline).

## Production notes

- Render budget (measured on the dev Mac): all 32 samples in 5.2 s including start-up, about 150 ms per card; cache by `(storyId, version, format, theme, locale)`; store PNG, serve with `Cache-Control: public, max-age=31536000, immutable` under a content hash.
- Satori limits that shaped the templates: flex only, no `gap` reliance on text nodes (use margins), trailing spaces in a text div are trimmed (use margins for separators), no WOFF2 or variable fonts.
- Samples use fictional events and sources; replace `src/sample-data.mjs` with API data.
