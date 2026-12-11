# reader-home progress (reader + home engineer)

Resume rule: check this list top to bottom; items marked [x] are done and tested.

## Plan
- [x] API: `GET /v1/services/most-read` (real analytics reads, min 10 in 48 h, top 5) + 3 tests (`apps/api/src/modules/services/most-read.ts`)
- [x] Mobile: pager math + reading list store (tests), StoryPager + persistent chrome (Geri, Yazı boyutu, Kaydet, Paylaş, Dinle), prev/next in header (code + tsc + vitest done; simulator check pending)
- [x] Mobile (code done, simulator check pending): topic tabs (Öne çıkanlar, Tümü, topics) with remembered tab, TopicDrawer with counts + follow, markets/weather in drawer, labels (En çok okunan / Senin için / Öne çıkan)
- [x] Web (code, tsc, vitest, biome done; browser check pending): ReadingListRecorder, StoryNav (arrows, keyboard, swipe, router.replace), action bar (Geri, Yazı boyutu, Kaydet, Paylaş, Özet/Dinle)
- [x] Web (same status): topic tabs + drawer with counts, labels, markets "veri yok" calm state
- [x] Verify (2026-12-05): `pnpm -r typecheck` clean; `pnpm test` shared 152, mobile 151, web 177, api 1101 all pass; `pnpm lint` 0 errors (14 pre-existing warnings); check:colors, check:logical-props, check:logical-native OK; `pnpm smoke` 86/86; Lighthouse home mobile simulated perf 1.0 / a11y 1.0 / BP 0.96, CLS 0; browser-pane screenshots at 390 and 1280 reviewed; skills run.
- [ ] Not done: iOS Simulator / Android emulator checks (not used).

## Decisions
- Labels: "En çok okunan" only from `/v1/services/most-read` (real reads); "Senin için" only when card `reason.kind` is a follow-* kind; "Öne çıkan" only from `flags.featured`.

## Mobile checks done
- Expo web export (EXPO_PUBLIC_QA=1) served from scratchpad, driven in the Browser pane at 390x844: home tabs, menu sheet (markets/weather, Benim Ada'm, topics, categories), story opens as pager, next arrow moves to the next story with persistent bar/header. Demo seed data is 9 days old, so highlights and topic counts are empty there (honest: no counts shown).
