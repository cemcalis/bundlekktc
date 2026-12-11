ingest: started; installed cheerio (html adapter: css-select + tolerant htmlparser2/parse5). next: normalize/adapters/registry
ingest: done normalize/*, adapters/* (smoke over 49 fixtures OK). next: registry, policy, persist, runner, health, scheduler, service, intake, cli, tests
ingest: done registry, policy, health, persist, og, runner. next: service+scheduler+plugin, intake+cli, tests, live check
ingest: done service+plugin+intake (typecheck clean). next: cli script alias, tests, live check
ingest: done cli (sources-add, verify-live scripts, alias sources:add). next: tests, live run
ingest: tests done (normalize, health, integration, intake, adapters over 49 fixtures). next: biome, live run
ingest: biome/typecheck/tests green (118 tests). running live check
ingest: LIVE CHECK 2026-11-26 (scripts/verify-live-ingest.mjs, temp DB): 48 feeds, 48 ok, 0 errors, seen 1429, new 723, dropped 641 (stale/dup/policy). Every feed yielded >=1 new item. Full table: .tmp/ingest/live.out
ingest: STATUS complete. Sources CLI: pnpm --filter @ada/api sources:add <url> or node scripts/sources-add.mjs <url> [--dry]. Handoff: articles.story_id IS NULL, state=visible.
```
source status http seen new drop ms
cyprus-today ok 200 429 22 407 1229
pio-kktc-en ok 200 12 12 0 39722
cyprus-mail ok 200 20 20 0 1494
cyprus-mail ok 200 20 20 0 753
cyprus-mail ok 200 20 20 0 481
cyprus-mail ok 200 20 1 0 696
cyprus-mail ok 200 20 8 12 1337
financial-mirror ok 200 10 4 6 1925
yeniduzen ok 200 40 40 0 513
kibris-gazetesi ok 200 20 20 0 1760
ozgur-gazete-kibris ok 200 20 20 0 4883
detay-kibris ok 200 11 11 0 604
gundem-kibris ok 200 40 28 12 741
gundem-kibris ok 200 20 19 0 361
gundem-kibris ok 200 20 16 4 553
gundem-kibris ok 200 20 2 1 1100
gundem-kibris ok 200 20 4 16 1135
gundem-kibris ok 200 20 5 14 787
kibris-manset ok 200 40 20 20 657
kibris-manset ok 200 20 15 4 383
kibris-manset ok 200 20 9 0 690
kibris-manset ok 200 20 6 14 1087
kibris-manset ok 200 20 14 6 1004
kibris-manset ok 200 20 7 13 920
kibris-genc-tv ok 200 40 20 20 766
haberkibris ok 200 40 39 1 11736
tak ok 200 15 15 0 4511
kktc-enformasyon-dairesi ok 200 12 12 0 38309
kktc-milli-egitim-bakanligi ok 200 10 10 0 589
gazimagusa-belediyesi ok 200 10 10 0 1963
girne-belediyesi ok 200 10 10 0 3896
lefke-avrupa-universitesi ok 200 10 10 0 1828
arucad ok 200 10 10 0 2153
akun ok 200 10 9 1 1734
ktff ok 200 20 20 0 1058
kibris-time ok 200 40 20 20 826
kibrisin-sesi ok 200 21 20 1 842
kibris-turk ok 200 39 20 19 760
kibris-turk ok 200 20 9 0 340
kibris-turk ok 200 20 9 10 719
kibris-turk ok 200 20 20 0 1140
kibris-turk ok 200 20 14 3 1015
kibris-turk ok 200 20 4 16 810
bugun-kibris ok 200 20 20 0 2391
kktc-haber ok 200 10 10 0 5882
kibris-gercek ok 200 20 20 0 995
halkin-sesi ok 200 40 20 20 817
kibris-haber ok 200 30 29 1 1655
```
