# Translation status

Source of truth for how trustworthy each locale is. `complete` in `locales.ts` stays `false` for every
locale below until a native speaker has reviewed BOTH the shared dictionary and the app-local strings
(`apps/web/src/messages/*.json`, `apps/mobile/src/i18n/app-*.ts`). `complete: false` means the locale is
reachable through the language switcher but is never auto-selected and never advertised in hreflang.

| Locale | Dir | Shared dictionary (`dictionaries/<code>.ts`) | App-local strings (web JSON, mobile app-*.ts) | Reviewed by native speaker |
| ------ | --- | -------------------------------------------- | --------------------------------------------- | -------------------------- |
| tr     | ltr | complete (source language)                   | complete                                      | owner (native)             |
| en     | ltr | complete                                     | complete                                      | yes (authoring language)   |
| de     | ltr | complete, MACHINE-TRANSLATED                 | missing: falls back to en                     | NO                         |
| fr     | ltr | complete, MACHINE-TRANSLATED                 | missing: falls back to en                     | NO                         |
| ru     | ltr | complete, MACHINE-TRANSLATED (plural few/many) | missing: falls back to en                   | NO                         |
| el     | ltr | complete, MACHINE-TRANSLATED                 | missing: falls back to en                     | NO                         |
| ar     | rtl | complete, MACHINE-TRANSLATED (6 plural forms) | mobile: small partial (`app-ar.ts`); web: falls back | NO                         |
| fa     | rtl | complete, MACHINE-TRANSLATED                 | missing: falls back to en                     | NO                         |

Notes
- Fallback chain: user locale -> en -> tr. Missing keys are never shown as raw keys while en/tr has them.
- A test (`packages/shared/test/i18n.test.ts`) fails when any registered locale misses a key, has an
  extra key, or drops/renames an ICU placeholder (`{brand}`, `{count}`, `{time}`...).
- Shared copy is ~110 short strings (tabs, actions, states, AI labels, rehber, settings, legal names).
  Screen-level copy is the larger part and is not translated yet.
- Fonts: web uses the system Arabic/Persian/Cyrillic/Greek fallback (the bundled brand fonts only ship
  latin + latin-ext). Mobile uses the platform font for those scripts. Verify visually before flipping
  `complete`.
- To promote a locale: native review -> translate the app-local files -> set `complete: true` in
  `locales.ts` -> hreflang and auto-detection start including it.
- Brand name is never hard-coded in translations: `{brand}` placeholder only.

RTL check (2026-11-27, headless Chrome on a production web build, /ar and /fa): `<html lang dir="rtl">` is set,
header, switcher and cards mirror (logo on the right, "older stories" arrow points left), Arabic/Persian shared
strings render in the system font (e.g. fa `feed.latest`). Most visible labels are still English because they are
app-local strings. Not checked: tablet widths, Android/iOS devices after the RTL restart prompt, long-text overflow.
