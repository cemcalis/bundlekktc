# web-polish progress (resumable)
Scratch: .tmp/web-polish/ (ada.db = copy of .tmp/local-ai/enrich150.db, shots/, lh-*.json, start-api.sh, start-web.sh). API on 5810, web build `.next-wp2` on 5811 (stop: `kill $(lsof -tiTCP:5810 -sTCP:LISTEN) $(lsof -tiTCP:5811 -sTCP:LISTEN)`). Tools (puppeteer-core + lighthouse) live in the session scratchpad `web-polish/tools`.
Machine was at load 100-260 for most of the run (other agents, simulators): absolute timings are inflated, CLS/layout results are not.

## Done
- [x] Hero image gate (api): `images/quality.ts` (URL words, size/aspect, same file on 3+ stories, white-page/flat-colour pixel test); applied when the proxy first fetches an image (`computeImageMeta().graphic` -> `allowed = 0`), on the stored thumbhash for older rows, and in `feed/mapper.ts` (cards, story hero, article cards). `imageRefFor` can resolve the exact vetted image (`originalUrl` option). Backfill job now every 60 s x 10, lead images first.
- [x] Teaser (api): `feed/teaser.ts` strips the generic "A, B ve C haberlerine göre:" opening, ends on a sentence or whole word (no dangling ve/ile), never repeats the headline.
- [x] Headline freshness (api): `feed/headline.ts`; without a gate-passed AI headline the card/story headline is the freshest well-written member title in the reader's language (stale = lead older than 3 h vs. newest member; English wire lead on a Turkish page -> Turkish member). Story page SEO title/breadcrumb now use the same headline.
- [x] StoryNav CLS: the bar's slot never disappears (direct visit shows "Son haberler" + "next = newest story"); measured 0.0575 -> 0 (see below).
- [x] Breadcrumb overflow at 390 px on story pages (page was 542 px wide), coverage rows overlapping source name and headline at 390 px, source links list collapsed (details) when > 5 sources, briefing empty state got a "Son haberler" action.
- [x] OG cards: Turkish text (ç ğ ı ö ş ü İ) and 232-char titles render correctly (shots/og/).

## Round 9 continuation (after machine restart; tools reinstalled in scratchpad)
- [x] Teaser v2 (api `feed/teaser.ts` + mapper): also strips "X'e göre ..." (only when X is one of the story's own sources), "Haberler.com'dan edinilen bilgiye göre,", "A ve B haberlerine göre ..." without colon, and a trailing "Sözcü haberine göre."; drops English teasers on tr pages (`looksEnglish`) and "canlı izle / nereden izlenir" SEO strings. Real feed (50 stories): 0 attribution openings left (was ~25), tests +5 in test/feed/teaser.test.ts.
- [x] a11y: summary pill accessible name now starts with its visible text ("Kısa özet: {title}", WCAG 2.5.3 label-content-name-mismatch fixed). Lighthouse a11y failures: 0.
- [x] SEO: game pages got real title/description + BreadcrumbList JSON-LD; legal-page meta description no longer built from template placeholders ("{{APP_NAME}} ..." in Künye) -> first real paragraph on a word (`features/legal/description.ts`, test/seo/legal-description.test.ts). seo-lint sample 120: 0 errors, only warns on /en/iletisim, /en/duzeltmeler (short title/description, no JSON-LD).
- Open (low): Künye description now reads as the first non-placeholder paragraph (AI provider note), should be a fixed sentence once the owner fills the template; EN legal pages lack JSON-LD.

## Lighthouse (mobile profile, default throttling, real-content copy, prod build)
| page | run | perf | LCP ms | CLS | TBT ms | a11y | failed a11y |
|---|---|---|---|---|---|---|---|
| home | before (round 8 build) | 0.96 | 1819 | 0 | 213 | 1 | label-content-name-mismatch |
| home | final | 1.00 | 1808 | 0 | 27 | 1 | none |
| story | before | 0.92 | 1753 | 0 | 21 | 1 | label-content-name-mismatch |
| story | final | 1.00 | 1811 | 0 | 8 | 1 | none |
Notes: one cold run right after boot gave LCP 2796 (machine load 50); 5 warm runs 1.8-1.9 s. StoryNav bar CLS re-measured on a direct story visit: 0 (was 0.0575; slot never disappears). Raw JSON: .tmp/web-polish/lh-*.json. Target LCP<2.5 s, CLS<0.05 met; no further perf changes were needed.

## Surface table (screenshots in .tmp/web-polish/shots)
| surface | viewport / mode | verdict | fixes | shot |
|---|---|---|---|---|
| home (featured, latest, widgets) | 390 l+d, 768 l, 1280 l+d, 1920 l | ok | hero logo gate, teaser, headline freshness | home-390-l/d, home-768-l, home-1280-l/d, home-1920-l |
| home ar (RTL), en | 390, 1280 / 390 | ok | - | home-ar-390/1280, home-en-390 |
| category | 390 | ok | - | cat-390 |
| story (images, long headline, many sources, timeline) | 390 l+d, 1280, ar 390, en 1280 | ok | breadcrumb overflow, coverage rows, sources details, nav slot | story-* |
| story summary sheet | 390 | ok | pill label | story-390-sheet |
| topic | 1280 | ok | - | topic-1280 |
| search results / empty | 1280 / 390 | ok | - | search-1280, searchempty-390 |
| daily summary (/ozet) | 390 | ok | empty state action | ozet-390 |
| legal, footer | 390 | ok | meta description | legal-390 |
| 404, offline | 390 | ok | - | 404-390, offline-390 |
| games | en 390 | ok | meta + JSON-LD | games-en-390 |
| OG card | tr long title + ç ğ ı ö ş ü İ | ok | - | og/ |
Not re-shot after the final teaser change: dark 768/1920, ar 1920 (layout unchanged, only teaser text differs; verified via HTML grep: no "haberlerine göre" on home).
Gates run: apps/web tsc 0, vitest 25 files/177 tests + legal test, api vitest test/feed 81, biome (0 errors, 8 pre-existing warnings), check:colors OK. pnpm smoke NOT re-run (no routes changed).
