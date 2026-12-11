# languages (i18n-engineer) progress

Resume: check this file, then `.tmp/languages/translate.log` (background job) and `.tmp/languages/cache/<code>.json`.
Scratch: `.tmp/languages/` (ada.db copy, start-api.sh 5850, start-web.sh 5851 build `.next-lang`, Metro 8097, sim `ada-languages` udid in sim.udid, shots/).
Stop what I started: `kill $(cat .tmp/languages/api.pid .tmp/languages/web.pid .tmp/languages/metro.pid)`, `xcrun simctl delete $(cat .tmp/languages/sim.udid)`.

## Pipeline (built, see docs/I18N.md)
collect.mjs -> translate.mjs (qwen3:8b) -> overrides.mjs (hand-written top 124 strings x 6 locales) -> build.mjs.
Rerun order: `node packages/shared/src/i18n/tools/translate.mjs --locales de,fr,ru,el,ar,fa --embed` (revalidates old results), then
`--retry-final` pass for leftovers, then `node packages/shared/src/i18n/tools/build.mjs`.

## Done
- [x] audit: no hard-coded Turkish literals in components (test `packages/shared/test/i18n-literals.test.ts`); fixed tr-TR in ChangeChip, FxStrip; read-aloud voice always tr-TR
- [x] web: Radix tabs/menus dir, story content `lang="tr"` + note, no Accept-Language redirect, offline page 8 languages, bidi isolates in formatMessage
- [x] mobile: story content note + accessibilityLanguage
- [x] parity tests web + mobile, overrides test, docs/I18N.md
- [x] de, fr translated (leaks found: model echoed the Turkish context line, validator extended, second pass needed)

## TODO
1. [ ] second pass de/fr (new validator) after ru/el/ar/fa finish; `--retry-final`
2. [ ] build.mjs, review 40/locale, TRANSLATION_STATUS.md
3. [ ] rebuild web `.next-lang`, screenshots ar/fa 390+1280 (home, story, settings, growth prompts, picker); iOS sim ar
4. [ ] gates: tsc (shared, web, mobile), vitest (shared, web, mobile), biome on changed files, check:colors, pnpm smoke
5. [ ] docs/DEVIATIONS.md entries
