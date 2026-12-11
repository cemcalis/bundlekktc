# profile-push progress
- [x] read docs; expo-server-sdk 8 installed in apps/api
- [x] contract/analytics.ts (channel classes, prop whitelist, metric/read-helper schemas)
- [x] profile module: routes + service (create/resolve/delete/export/retention), 12 tests + full-app rate-limit test
- [x] analytics module: POST /v1/events, rollupDaily, retention, read helpers, 12 tests (DST/day boundary, DNT/GPC, search k-anon)
- [x] push module: dry-run default, maybePushBreaking, pushDigest, receipts, scans, 19 tests with mocked Expo
- [x] vitest (test/profile, test/push, test/analytics: 44 tests), tsc (api + shared), biome clean on owned files
- [x] curl e2e on port 5923 with seeded temp DB: create -> follow -> bookmark -> push-token -> patch -> history -> events -> export -> delete (204, then 401, rows gone); server stopped
- Notes: REQUESTS.md (config env vars, admin helpers, client rules), DEVIATIONS.md (ticket id in notification_log.error, deep-merge PATCH, day semantics)
- Not done: webpush (VAPID) sending (tokens stored, sender skips kind=webpush); live Expo send never exercised (mock only)
