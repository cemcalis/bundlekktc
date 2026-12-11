# web-parity progress
- [x] API web push: apps/api/src/modules/push/web-push.ts (VAPID + RFC8291, no deps), service.ts dual channel (expo|webpush), GET /v1/push/web-key, tests test/push/web-push.test.ts
- [ ] web: clickbait UI, Kisa, reader, summary sheet, offline SW, push opt-in, digest queue polish
- [x] web (typecheck/tests green): clickbait (HeadlineMark on cards + HeadlineTransparency/ReportHeadline on story), Kisa (/kisa deck), reader (/okuyucu/[slugId]), CardSummary ("Ozet" pill sheet on every card), push opt-in (features/push), SW v2 (offline/saved/refresh/push), SwBridge, DigestPlayer queue polish
- [ ] build + headless Chrome screenshots + SW offline test; docs/DEVIATIONS.md entries
- messages: features/kisa/messages.ts (namespace Parity) merged in i18n/request.ts
- [x] DONE: build ok, typecheck/vitest (web 99, api 992)/biome/check:logical-props green; check:colors fails only on packages/shared/src/contract/games.ts (not ours). Headless Chrome e2e (CDP): Kisa keyboard+touch swipe+reduced motion, SW offline (/kisa, home, offline page, banner), report POST, push card value-gate; push delivery cannot run headless (no FCM), covered by api fake-push tests. Screens: scratchpad web-parity/*.png.
- Open: AI headline mark verified only on a hand-edited demo story (seed has no differing neutral titles); apps/web/.next-web-parity build dir left (ignorable).
