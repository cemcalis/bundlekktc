# parity-closer progress
- [start 2026-11-30] step1 verify baseline
- baseline: tc/lint/colors green; fixed feed.test.ts popular (clock pin); added games data-files test + ensure-env guard (note: running it created .env from .env.example, gitignored); API boot OK with answers.json; missing-file case not exercised destructively (sandbox denied moving data; static JSON imports are bundled by tsup)
- next: smoke, wiring audit, feature gaps
- API done: engage module (authors, likes, translation route target tr|en), author follow/mute, search authors, extras/author_key, shared contract engage.ts + client; test/engage 7 pass. Smoke 39/39 green at baseline.
- next: web pages (hakkimizda/iletisim/reklam/yazar), like button, translate toggle, nav+sitemap, header ticker/weather, mobile
- web: company pages, authors page/like/translation box/mute, search authors, FxStrip 7 ccy + WeatherChip, Global edition link, footer/sitemap, digest transcript sync, /okuyucu index. NEXT: web tests, mobile parity, run all checks, PARITY.md
- tests: 1321 green (149+60+107+1005) incl. new engage/data-files/wiring; fixtures updated. NEXT: smoke additions, run smoke, visual check, PARITY.md
- done: calm push, filter sheet web, highlights carousel, kisa h1, smoke 86/86, tests 1325. NEXT: PARITY.md + DEVIATIONS + final
- DONE parity-closer 2026-11-30: PARITY.md written, DEVIATIONS logged. tests 1325 (+24 scripts), smoke 86/86, typecheck/colors/logical green, lint errors only in visual agents' files.
