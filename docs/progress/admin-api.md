# admin-api progress
- [x] read docs; item 1 fix in ingest/registry.ts (syncRegistry treats hot-column divergence as admin override); test pending
- plan: modules/admin/{settings,auth,takedown,sources,stories,moderation,social,ops,routes*,index}.ts ; contract/admin.ts ; tests in apps/api/test/admin
- [x] services written: auth settings takedown sources stories moderation social digests insights (typecheck ok). TODO: ops.ts, service.ts+index.ts routes, contract/admin.ts, tests, wiring (feed/ai/content/services), curl verify
- [x] ops.ts, contract/admin.ts written. TODO: routes.ts + service.ts + index.ts, tests, REQUESTS, verify
- [x] routes.ts public.ts index.ts service.ts done, typecheck ok, services hook, ai/content wiring. TODO: tests, REQUESTS, biome, curl verify
- [x] routes tests pass (9). TODO: registry-sync test, sources service tests, REQUESTS, biome, curl verify, full suite
- [x] tests: routes(9) sources(7) workflows(5); REQUESTS added. TODO: biome, full suite+typecheck, curl verify
- [x] verified: curl 401/sources/bulk/takedown/election; restart keeps 27 AI switches; full suite 646 pass, tsc clean, biome clean on owned files. DONE.
