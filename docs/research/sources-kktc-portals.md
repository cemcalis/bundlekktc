# KKTC online portals — source verification (src-kktc-portals)

Verified 2026-11-25 (re-checked 23:54 UTC with real curl runs, UA `AdaBot/0.1 (research)`, 1 req/s/host). Registry: `apps/api/data/sources/kktc-portals.json`. Fixtures: `apps/api/test/fixtures/feeds/<sourceId>--<label>.<xml|json>` (5 items each, original bytes kept).

Result: 8 outlets enabled (13 feeds), 4 outlets present but disabled. All enabled feeds: HTTP 200, `xmllint`/`jq` clean, UTF-8 declared and real (no mojibake), at least 10 items, newest item within 72 h, stable guid/link across two fetches (re-fetch spot-checked on kibris-time and kibris-haber; the guid and link of the sampled items were identical).

## Evaluation table

| Source id | Verdict | Final host | Feed(s) | Cadence (observed) | Images | Policy notes | Quirks |
|---|---|---|---|---|---|---|---|
| kibris-time | enabled, w 0.55 | www.kibristime.com | `/rss` (40 items) | newest 6 h old, tens/day | enclosure 1280x720 | robots allows `/rss`; no noai/TDM; tosReviewed=false | tail has old evergreen/gallery items: filter by pubDate; category feeds mis-tagged, not enabled; pubDate +0300 |
| kibrisin-sesi | enabled, w 0.5 | www.kibrisinsesi.com | `/rss` (21) | newest 4 h | enclosure | same as above | generic categories, classifier needed; category feeds fall back to main |
| kibris-turk | enabled, w 0.5 | www.kibristurk.com | `/rss` + spor, ekonomi, dunya, magazin, teknoloji (6 feeds) | main 3 h; teknoloji low-frequency (55 h, still < 72 h) | enclosure | same as above | ~half of main is agency/world/sports; category feeds verified genuine; `/rss/kibris`, `/rss/yasam` mixed, not enabled |
| bugun-kibris | enabled, w 0.45 | bugunkibris.com | wp-json `?per_page=20&_embed=1` (20) | newest 7 h | wp-embed featured media 20/20 | robots allows all; tdmrep.json 403 (Cloudflare); no noai | `/feed` RSS has no images and full content:encoded; use wp-json; mostly KIBRIS category |
| kktc-haber | enabled, w 0.3 | kktchaber.com | `/feed/` (10) | newest 3 h | first img in content:encoded (8/10) | robots: only /wp-admin | partisan-leaning during election period, consider muted by default; HTML `<p>` descriptions; wp-json has better images |
| kibris-gercek | enabled, w 0.45 | www.kibrisgercek.com | `/rss` (20) | newest 4 h | enclosure | Nova CMS template robots, allowed | nearly all tagged KIBRIS, classifier needed; campaign-heavy |
| halkin-sesi | enabled, w 0.5 | www.halkinsesikibris.com | `/rss` (40) | newest 6.5 h | enclosure | robots allows | strong local sports (football, volleyball); tail has old galleries |
| kibris-haber | enabled, w 0.5 | kibrishaber.com | `/rss/tr.xml` (30) | newest 9.6 h | media:content webp | robots has `Content-Signal: search=yes,ai-train=no,use=reference` and blocks ClaudeBot/GPTBot etc.; AdaBot not named, `*` allows | pubDate in GMT; see open question on the AI signal |
| kibris-detay | disabled, w 0.25 | www.kibrisdetay.com | `/rss` (10) | fresh (4 h) | partial | robots allows | re-publisher of other outlets' copy, images hot-linked from another outlet: duplicate and image-rights risk |
| son-dakika-kibris | disabled, w 0.25 | sondakikakibris.com | `/rss.xml` (50) | fresh (2 h) | media:content | robots allows | no masthead or editorial identity, rewritten agency copy, much Turkey/world; technically healthy, held for provenance; slow responses (20-25 s) |
| lefkosa-haber | disabled, w 0.3 | lefkosahaber.com | `/feed/` (10) | STALE: newest 2026-09-30 (56 days) | wp-embed | not reviewed beyond freshness | re-check later |
| ekonomi-kibris | disabled, w 0.4 | www.ekonomikibris.com | `/rss.xml` (20) | STALE: newest 2026-08-16 | enclosure + media:thumbnail | not reviewed beyond freshness | economy-only; re-check periodically |

## Rejected / not in registry
- Candidates from scope (kibrisgenctv.com, gundemkibris.com, detaykibris.com, kibrismanset.com, haberkibris.com, yeniduzen, kibrisgazetesi etc.): feeds and fixtures exist in the repo but they belong to the newspaper/other-scope registry (`kktc-newspapers.json`), so they are intentionally not duplicated here (see openQuestions in the report).
- Cyprus Time / Kıbrıs Haber Ajansı / Kıbrıs TV: no separately confirmed active feed in this pass; not enabled, not guessed.
- Sports-only, student/university portals: not found active with usable feeds in this scope; university and municipality sites belong to the official registry.
- No outlet was found to clearly forbid reuse, so no `reuse="forbidden"`. No paywall or access control was bypassed; only public feed endpoints were used.

## Adapter needs
- Plain RSS 2.0 for all XML feeds (UTF-8, no charset conversion needed).
- wp-json adapter for bugun-kibris: featured image from `_embedded["wp:featuredmedia"][0].source_url`, text from `excerpt.rendered` (strip HTML), date from `date_gmt` (UTC, no suffix: append Z).
- Image extraction chain: enclosure, media:content, first `<img>` in content:encoded (kktc-haber), wp-embed.
- Date quirks: Nova CMS feeds use +0300 offsets; kibris-haber and WordPress feeds use GMT/+0000; always parse RFC 822 with offset, never assume local time.
- Freshness filter: drop items older than the feed's own window (several feeds append stale gallery/evergreen items at the tail).
- Category mapping: most portals expose only generic categories; rely on the classifier for `category: null` feeds.
- Strip tracking parameters if present; links observed were already canonical.
