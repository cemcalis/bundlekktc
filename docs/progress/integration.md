# integration progress (done)
Verified 2026-11-27: typecheck 0 errors (5 projects); tests 908 pass (shared 145, web 89, mobile 24, api 650); biome lint exit 0 (7 warnings, 4 infos); check:colors OK; build OK; pnpm smoke 39/39 (15 s).
- Boot: apps/api/drizzle/0000_init.sql; src/db/bootstrap.ts (migrate, adopt push-created DBs, FTS, seed-if-empty in dev via ADA_SEED_DEMO_ON_EMPTY); pnpm dev creates .env from .env.example (scripts/ensure-env.mjs); api dev/start read ../../.env.
- REQUESTS honored: error handler (AppError.status, 422 validation_failed), election banner from admin settings (/v1/config max-age 10 s + 2 s memo), scheduler jobs listed on admin health (auto), services overview 1.8 s per-upstream budget + boot warm-up, on-demand story AI (extractive without key) after bulk AI enable, feed images via images.imageRefFor, ADA_ELECTION_MODE=true in .env.example.
- Web wiring added: rewrites (/l, /og, robots.txt, sitemaps, feed, indexnow key), /ara -> /arama redirect, NewsArticle image falls back to the /og card.
- Live run (real feeds): 744 articles, 510 stories, 72 multi-source; bulk AI enabled 27 of 40 sources; summaries and photos render light and dark.
- Perf (live DB, API on loopback, 70 req each): feed home p95 2.1 ms (cold 31), stories 3.7, category 2.1, breaking 0.9, search 5-9, config 0.6, overview 1.5, story detail 1.4. Web route JS ~337-349 kB gzip (shared 19-20 chunks, 1.06-1.10 MB raw), CSS 14 kB gzip.
- Open: web JS baseline is heavy (~345 kB gzip/route); web SSR must forward X-Forwarded-For (REQUESTS).
