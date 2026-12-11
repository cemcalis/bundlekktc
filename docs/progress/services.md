# services progress (complete)
- Research done and recorded in docs/research/local-services.md (licence verdicts, TTLs, attribution, failure modes).
- Code: apps/api/src/modules/services/** (weather, fx, gold, prayer, pharmacies, static-data, engine, store, service, index plugin + scheduler jobs).
- Data: apps/api/data/services/{holidays,emergency}.json (districts.json kept as is).
- Tests: apps/api/test/services/** (36 tests, offline) + fixtures; whole api suite 280 passing; typecheck and biome clean.
- scripts/verify-live-services.mjs: 9/9 PASS on 2026-11-26. API smoke run on a random port with temp DB: all routes 200.
- Dependency added: adhan ^4.4.6 in apps/api/package.json.
- Open: KKTC authority prayer table not reachable (compared with Diyanet KKTC tables); KTEB licence unclear; UV/precip fields need contract extension (see docs/REQUESTS.md).
