# Ada source catalog

Generated 2026-12-05 by the sources-kktc scout. Catalog files: `apps/api/data/sources/{kktc-*,tr-*,world*}.json` (schema: BRIEF §12, `packages/shared/src/contract/source.ts`). Every enabled source below was fetched live on 2026-12-05 (HTTP status, item count, newest item date and per-feed health are stored in `verified` of each JSON entry).

Commands (all polite: Ada bot user agent, 1 request/second per host, robots.txt respected, nothing written to a database):

- `pnpm sources:check [--all] [--only id,id] [--json out.json] [--write]` health table: status, items, newest age, items/day, image/excerpt/author share, robots, latency. `--write` stores the measurement in each source's `verified`/`license` block (never touches `enabled`).
- `pnpm --filter @ada/api sources:doc [out.md]` re-renders the table at the end of this file from the JSON.
- Admin API (already existing, reused): `GET /v1/admin/health` (ingest health board) and `GET /v1/admin/sources` (every source with its latest health and runs).

## Counts (2026-12-05)

| region | sources | enabled | enabled and live today | enabled feeds |
|---|---|---|---|---|
| kktc | 40 | 31 | 31 | 46 |
| tr | 48 | 45 | 45 | 91 |
| world | 36 | 33 | 33 | 52 |
| total | 124 | 109 | 109 | 189 |

KKTC mix (enabled): 10 newspapers, 9 portals, 1 agency (TAK), 3 official (incl. PIO English), 2 municipalities, 4 universities, 1 sports federation (KTFF), 1 blog. Region `world` also holds the clearly labeled Greek-Cypriot-side English context source Cyprus Mail (BRIEF does not forbid it; neutral wording rules apply in AI prompts).

## Defaults (BRIEF §16, CONTENT-POLICY)

- Every catalog source: `reuse = snippet+link` (<= 300 chars from the feed description + link to the publisher), `aiProcessing = none` until the owner enables AI per source in admin. No full texts are copied or stored.
- `link-only` (headline + link, no excerpt, AI off) where the scan found terms that explicitly restrict automated collection or AI use, or an upstream robots Content-Signal/TDM reservation: see the list under "Owner decisions".
- `ToS` column: `scan` = an automated keyword scan of the site's künye / terms / gizlilik / footer pages ran (it is NOT a legal review); `no` = no terms page reachable, so `tosReviewed` stays false.
- Sources that failed live verification or are blocked by robots/bot challenges are disabled with the reason in `verified.notes`; nothing is bypassed.

## Pipeline run (real, offline DB)

`ADA_DB_PATH=.tmp/sources-kktc/ada.db pnpm --filter @ada/api pipeline:once` on 2026-12-05: 189 feeds, 188 ok, 0 errors, 1 skipped (cnet: robots lookup failed once, allowed on re-check), 4561 new articles (kktc 735 rows before cross-feed de-dup, tr 2615, world 1211), 7703 seen, 2689 dropped (older than maxAgeDays or invalid). Clustering: 3463 stories, 461 with 2+ sources (max 21 sources). Regions in DB: kktc 512 articles, tr 1861, world 1090. Parse quality (all 31 KKTC sources 100% dated, no mojibake): see table. The run predates the final `link-only` ToS downgrades; excerpts of those sources are dropped at normalization from now on.

| source | feeds ok | new items | seen | dropped | median ms | image | excerpt | dated |
|---|---|---|---|---|---|---|---|---|
| akun | 1/1 | 7 | 10 | 3 | 1787 | 0% | 100% | 100% |
| arucad | 1/1 | 10 | 10 | 0 | 2157 | 70% | 100% | 100% |
| bugun-kibris | 1/1 | 20 | 20 | 0 | 3019 | 100% | 100% | 100% |
| cyprus-today | 1/1 | 24 | 451 | 427 | 2239 | 100% | 92% | 100% |
| detay-kibris | 1/1 | 5 | 5 | 0 | 1132 | 100% | 0% | 100% |
| gazedda-kibris | 1/1 | 9 | 20 | 11 | 7743 | 100% | 100% | 100% |
| gazimagusa-belediyesi | 1/1 | 10 | 10 | 0 | 2202 | 70% | 100% | 100% |
| girne-belediyesi | 1/1 | 10 | 10 | 0 | 3577 | 50% | 90% | 100% |
| girne-universitesi | 1/1 | 10 | 10 | 0 | 3368 | 100% | 80% | 100% |
| gundem-kibris | 6/6 | 70 | 140 | 54 | 883 | 100% | 0% | 100% |
| haberkibris | 1/1 | 40 | 40 | 0 | 12205 | 30% | 10% | 100% |
| halkin-sesi | 1/1 | 20 | 40 | 20 | 1114 | 100% | 100% | 100% |
| kibris-gazetesi | 1/1 | 20 | 20 | 0 | 2070 | 100% | 100% | 100% |
| kibris-genc-tv | 1/1 | 20 | 40 | 20 | 841 | 100% | 95% | 100% |
| kibris-gercek | 1/1 | 20 | 20 | 0 | 1172 | 100% | 100% | 100% |
| kibris-haber | 1/1 | 30 | 30 | 0 | 2039 | 97% | 100% | 100% |
| kibris-manset | 6/6 | 63 | 140 | 70 | 957 | 100% | 100% | 100% |
| kibris-postasi | 1/1 | 40 | 40 | 0 | 1670 | 95% | 0% | 100% |
| kibris-time | 1/1 | 19 | 40 | 21 | 1418 | 100% | 100% | 100% |
| kibris-turk | 6/6 | 86 | 139 | 50 | 998 | 100% | 100% | 100% |
| kibrisin-sesi | 1/1 | 20 | 21 | 1 | 1152 | 100% | 100% | 100% |
| kktc-enformasyon-dairesi | 1/1 | 12 | 12 | 0 | 44811 | 100% | 100% | 100% |
| kktc-haber | 1/1 | 10 | 10 | 0 | 7486 | 10% | 100% | 100% |
| kktc-milli-egitim-bakanligi | 1/1 | 10 | 10 | 0 | 977 | 70% | 100% | 100% |
| ktff | 1/1 | 20 | 20 | 0 | 1117 | 100% | 0% | 100% |
| lefke-avrupa-universitesi | 1/1 | 10 | 10 | 0 | 1846 | 40% | 60% | 100% |
| ozgur-gazete-kibris | 1/1 | 20 | 20 | 0 | 5377 | 100% | 95% | 100% |
| pio-kktc-en | 1/1 | 12 | 12 | 0 | 50112 | 100% | 100% | 100% |
| star-kibris | 1/1 | 34 | 60 | 21 | 1488 | 100% | 0% | 100% |
| tak | 1/1 | 15 | 15 | 0 | 5062 | 100% | 0% | 100% |
| yeniduzen | 1/1 | 39 | 40 | 1 | 1179 | 100% | 90% | 100% |

Notes: html adapters (Kıbrıs Postası, Star Kıbrıs, TAK) have no excerpts by design (list pages carry none); Star Kıbrıs dates come from the `ddMMyyyy` image folder and Kıbrıs Postası from "N saat önce" stamps (`parseRelativeTime`). Haber Kıbrıs image share is 30% (feed carries images for a minority of items). Median latency is the per-feed ingest duration inside the run (includes the 1 rps host limiter; hosts with several feeds look slower).

## Owner decisions needed

1. **Written permission** (ask the publishers, log in `docs/REQUESTS.md`) before moving off `link-only` or enabling AI: Habertürk, BBC News / BBC Sport / BBC Türkçe (BBC RSS is non-commercial only), Euronews EN, Al Jazeera EN, The Verge, TechCrunch (terms restrict bots/AI), Guardian, NPR, Independent, Sky News/Sports, Bloomberg and Star Kıbrıs (these were set to `link-only` by earlier scouts for robots/TDM reservation signals, see each `license.notes`).
2. **Recommended permission, kept at snippet+link**: copyright notices forbidding reproduction (even with attribution): Detay Kıbrıs, Gündem Kıbrıs, Kıbrıs Postası, Kıbrısın Sesi, Kıbrıs Türk, Kıbrıs Time, Halkın Sesi, Cyprus Today, and national dailies Hürriyet, Milliyet, Sözcü, Cumhuriyet, Vatan, Ensonhaber, GZT, Ekonomim, Dünya, A Spor (the boilerplate is near universal in Turkish media; aggregator excerpt + link is the standard practice but it is the owner's legal call).
3. **Blocked by Cloudflare / TLS, not bypassed**: BRT (brtk.net, Content-Signal ai-train=no), Lefkoşa Türk Belediyesi, İskele Belediyesi, Financial Mirror, in-cyprus, `*.gov.ct.tr` hosts with incomplete TLS chains (Cumhurbaşkanlığı, Meclis, ministries). A feed/allowlist agreement with BRT is the single most valuable ask: it is the public broadcaster.
4. **Outlets the owner listed with no verifiable feed**: Kıbrıs Havadis, Volkan, Diyalog, Politika, Afrika, Kıbrıs Telgraf, Yenigün, LGC News (parked domain), KKTC Merkez Bankası and Meteoroloji (no news feed). Domains tried were unreachable or a different entity; if the owner has the current official URLs, send them and they go through the same verification. Search quota ran out mid-discovery, so a human lead beats more guessing.
5. **Disabled for staleness** (re-enable when cadence returns): Kıbrıs Aktüel, Kıb-Tek duyuruları, Lefkoşa Haber, Ekonomi Kıbrıs, Cyprus Scene, ODTÜ KKK (feed lists program pages), KKTC Cumhurbaşkanlığı (placeholder feed).
6. **Unreviewed terms**: sources with ToS `no` in the table have no reachable terms page (several municipalities, KTFF, MEB, LAÜ, and a few TR/world sites). Confirm manually.
7. **Fragile html adapters** (no RSS exists): Kıbrıs Postası, Star Kıbrıs, TAK. If the layout changes they fail loudly in `sources:check`; ask the publishers for feeds.
8. Political naming: AI prompts use "KKTC"; the catalog stores publisher names exactly as they brand themselves; no ownership/leaning labels were added because none were documented.

## Source table

### KKTC

| id | name | host | kind | lang | feeds | /day | state | ToS | reuse | AI |
|---|---|---|---|---|---|---|---|---|---|---|
| tak | Türk Ajansı Kıbrıs | tak.gov.ct.tr | agency | tr | 1x html | 16 | enabled | scan | snippet+link | off |
| gazedda-kibris | Gazedda Kıbrıs | gazeddakibris.com | blog | tr | 1x wp-json | 0.4 | enabled | scan | snippet+link | off |
| gazimagusa-belediyesi | Gazimağusa Belediyesi | gazimagusabelediyesi.org | municipality | tr | 1x rss | 0 | enabled | no | snippet+link | off |
| girne-belediyesi | Girne Belediyesi | girnebelediyesi.com | municipality | tr | 1x rss | 0.1 | enabled | no | snippet+link | off |
| cyprus-today | Cyprus Today | cyprustodayonline.com | newspaper | en | 1x rss | 3.1 | enabled | scan | snippet+link | off |
| detay-kibris | Detay Kıbrıs Gazetesi | detaykibris.com | newspaper | tr | 1x rss | 3.5 | enabled | scan | snippet+link | off |
| gundem-kibris | Gündem Kıbrıs | gundemkibris.com | newspaper | tr | 6x rss | 58 | enabled | scan | snippet+link | off |
| halkin-sesi | Halkın Sesi | halkinsesikibris.com | newspaper | tr | 1x rss | 2.9 | enabled | scan | snippet+link | off |
| kibris-gazetesi | Kıbrıs Gazetesi | kibrisgazetesi.com | newspaper | tr | 1x wp-json | 64.8 | enabled | scan | snippet+link | off |
| kibris-manset | Kıbrıs Manşet | kibrismanset.com | newspaper | tr | 6x rss | 11.5 | enabled | scan | snippet+link | off |
| kibris-postasi | Kıbrıs Postası | kibrispostasi.com | newspaper | tr | 1x html | 44.4 | enabled | scan | snippet+link | off |
| ozgur-gazete-kibris | Özgür Gazete Kıbrıs | ozgurgazetekibris.com | newspaper | tr | 1x wp-json | 8.9 | enabled | scan | snippet+link | off |
| star-kibris | Star Kıbrıs | starkibris.net | newspaper | tr | 1x html | 5.6 | enabled | scan | link-only | off |
| yeniduzen | Yenidüzen | yeniduzen.com | newspaper | tr | 1x rss | 35.8 | enabled | scan | snippet+link | off |
| kktc-enformasyon-dairesi | KKTC Enformasyon Dairesi (Basın-Yayın ve Enformasyon) | pio.mfa.gov.ct.tr | official | tr | 1x rss | 1.3 | enabled | scan | snippet+link | off |
| kktc-milli-egitim-bakanligi | KKTC Milli Eğitim Bakanlığı | mebnet.net | official | tr | 1x rss | 0.4 | enabled | no | snippet+link | off |
| pio-kktc-en | KKTC Enformasyon Dairesi (Public Information Office, English) | pio.mfa.gov.ct.tr | official | en | 1x rss | 0.3 | enabled | scan | snippet+link | off |
| bugun-kibris | Bugün Kıbrıs | bugunkibris.com | portal | tr | 1x wp-json | 67.5 | enabled | scan | snippet+link | off |
| haberkibris | Haberkıbrıs | haberkibris.com | portal | tr | 1x rss | 43.6 | enabled | scan | snippet+link | off |
| kibris-genc-tv | Kıbrıs Genç TV | kibrisgenctv.com | portal | tr | 1x rss | 2.9 | enabled | scan | snippet+link | off |
| kibris-gercek | Kıbrıs Gerçek | kibrisgercek.com | portal | tr | 1x rss | 45.7 | enabled | scan | snippet+link | off |
| kibris-haber | Kıbrıs Haber | kibrishaber.com | portal | tr | 1x rss | 6.7 | enabled | scan | snippet+link | off |
| kibris-time | Kıbrıs Time | kibristime.com | portal | tr | 1x rss | 2.9 | enabled | scan | snippet+link | off |
| kibris-turk | Kıbrıs Türk Haber | kibristurk.com | portal | tr | 6x rss | 13.6 | enabled | scan | snippet+link | off |
| kibrisin-sesi | Kıbrıs'ın Sesi | kibrisinsesi.com | portal | tr | 1x rss | 2.9 | enabled | scan | snippet+link | off |
| kktc-haber | KKTC Haber | kktchaber.com | portal | tr | 1x rss | 71.5 | enabled | no | snippet+link | off |
| ktff | Kıbrıs Türk Futbol Federasyonu | ktff.org | sports-body | tr | 1x html | 1.7 | enabled | no | link-only | off |
| akun | Akdeniz Karpaz Üniversitesi | akun.edu.tr | university | tr | 1x rss | 0 | enabled | scan | snippet+link | off |
| arucad | Girne Amerikan Üniversitesi ARUCAD (Sanat, Tasarım ve Mimarlık) | arucad.edu.tr | university | tr | 1x rss | 0.3 | enabled | scan | snippet+link | off |
| girne-universitesi | Girne Üniversitesi | kyrenia.edu.tr | university | tr | 1x rss | 1 | enabled | scan | snippet+link | off |
| lefke-avrupa-universitesi | Lefke Avrupa Üniversitesi (LAÜ) | eul.edu.tr | university | tr | 1x rss | 0.4 | enabled | no | snippet+link | off |
| cyprus-scene | CyprusScene | cyprusscene.com | blog | en | 1x rss | 0.1 | off: STALE: newest item 11 days old, about 6 posts per month. Disabled; re-enable only if cadence improves. WordPre | scan | snippet+link | off |
| kibris-aktuel | Kıbrıs Aktüel | kibrisaktuel.com | newspaper | tr | 1x rss | 0 | off: STALE: newest item 2026-05-13, ~6 months before verification date, so enabled=false. WordPress feed otherwise  | scan | snippet+link | off |
| kibtek | Kıbrıs Türk Elektrik Kurumu (Kıb-Tek) | kibtek.com | official | tr | 1x rss | 0 | off: STALE: newest 75 days old; 10 items span 18 months (~1 per 2 months). Disabled. Power-cut data needs another s | scan | snippet+link | off |
| kktc-cumhurbaskanligi | KKTC Cumhurbaşkanlığı | kktcb.gov.ct.tr | official | tr | 1x rss | 0 | off: STALE and placeholder: feed has 1 item from 2022. Disabled; presidential news comes via TAK/PIO. | no | snippet+link | off |
| ekonomi-kibris | Ekonomi Kıbrıs | ekonomikibris.com | portal | tr | 1x rss | 0 | off: STALE: economy-only portal, newest item 101 days old; feed otherwise fine (enclosure+media:thumbnail+content:e | no | snippet+link | off |
| kibris-detay | Kıbrıs Detay | kibrisdetay.com | portal | tr | 1x rss | 56 | off: Feed valid but only 10 items and images only in 3/10 content blobs; wp-json has 20/20 featured media. | scan | snippet+link | off |
| lefkosa-haber | Lefkoşa Haber | lefkosahaber.com | portal | tr | 1x rss | 0 | off: STALE: newest item is 56 days old. | no | snippet+link | off |
| son-dakika-kibris | Son Dakika Kıbrıs | sondakikakibris.com | portal | tr | 1x rss | 258.5 | off: Technically healthy (50 items, all <72h, media:content webp). Held back for quality/provenance, not for techni | scan | snippet+link | off |
| metu-ncc | ODTÜ Kuzey Kıbrıs Kampusu | ncc.metu.edu.tr | university | en | 1x rss | 0 | off: Drupal RSS lists any recently edited node (program pages like /seesphd/contact, duplicates), not just news; on | scan | snippet+link | off |

### TR

| id | name | host | kind | lang | feeds | /day | state | ToS | reuse | AI |
|---|---|---|---|---|---|---|---|---|---|---|
| aa | Anadolu Ajansı | aa.com.tr | agency | tr | 5x rss | 210.9 | enabled | scan | snippet+link | off |
| aa-en | Anadolu Agency (English) | aa.com.tr | agency | en | 2x rss | 36 | enabled | no | snippet+link | off |
| teknoblog | Teknoblog | teknoblog.com | blog | tr | 1x rss | 78.5 | enabled | scan | snippet+link | off |
| chip-online | CHIP Online | chip.com.tr | magazine | tr | 1x rss | 1.7 | enabled | scan | snippet+link | off |
| evrim-agaci | Evrim Ağacı | evrimagaci.org | magazine | tr | 1x rss | 3.6 | enabled | no | snippet+link | off |
| hurriyet-kelebek | Hürriyet Kelebek | hurriyet.com.tr | magazine | tr | 1x rss | 7 | enabled | scan | snippet+link | off |
| aksam | Akşam | aksam.com.tr | newspaper | tr | 1x rss | 240 | enabled | scan | snippet+link | off |
| birgun | BirGün | birgun.net | newspaper | tr | 1x rss | 172.4 | enabled | no | snippet+link | off |
| cumhuriyet | Cumhuriyet | cumhuriyet.com.tr | newspaper | tr | 1x rss | 277.9 | enabled | scan | snippet+link | off |
| daily-sabah | Daily Sabah | dailysabah.com | newspaper | en | 2x rss | 46.6 | enabled | scan | snippet+link | off |
| dunya-gazetesi | Dünya Gazetesi | dunya.com | newspaper | tr | 1x rss | 69.4 | enabled | scan | snippet+link | off |
| evrensel | Evrensel | evrensel.net | newspaper | tr | 1x rss | 155.8 | enabled | scan | snippet+link | off |
| haberturk | Habertürk | haberturk.com | newspaper | tr | 8x rss | 259.1 | enabled | scan | link-only | off |
| hurriyet | Hürriyet | hurriyet.com.tr | newspaper | tr | 5x rss | 30.4 | enabled | scan | snippet+link | off |
| karar | Karar | karar.com | newspaper | tr | 1x rss | 164.8 | enabled | scan | snippet+link | off |
| milliyet | Milliyet | milliyet.com.tr | newspaper | tr | 2x rss | 35.7 | enabled | scan | snippet+link | off |
| sabah | Sabah | sabah.com.tr | newspaper | tr | 7x rss | 493.8 | enabled | scan | snippet+link | off |
| sozcu | Sözcü | sozcu.com.tr | newspaper | tr | 6x rss | 225 | enabled | scan | snippet+link | off |
| star | Star | star.com.tr | newspaper | tr | 1x rss | 196.4 | enabled | scan | snippet+link | off |
| takvim | Takvim | takvim.com.tr | newspaper | tr | 1x rss | 52.4 | enabled | scan | snippet+link | off |
| vatan | Vatan | gazetevatan.com | newspaper | tr | 1x rss | 44.9 | enabled | scan | snippet+link | off |
| bianet | bianet | bianet.org | portal | tr | 2x rss | 23.1 | enabled | no | snippet+link | off |
| bianet-en | bianet English | bianet.org | portal | en | 1x rss | 3.3 | enabled | no | snippet+link | off |
| diken | Diken | diken.com.tr | portal | tr | 1x rss | 60 | enabled | scan | snippet+link | off |
| donanimhaber | DonanımHaber | donanimhaber.com | portal | tr | 1x rss | 38.1 | enabled | no | snippet+link | off |
| egirisim | egirisim | egirisim.com | portal | tr | 1x rss | 2.3 | enabled | scan | snippet+link | off |
| ekonomim | Ekonomim | ekonomim.com | portal | tr | 1x rss | 160.4 | enabled | scan | snippet+link | off |
| ensonhaber | Ensonhaber | ensonhaber.com | portal | tr | 1x rss | 220.1 | enabled | scan | snippet+link | off |
| gzt | GZT | gzt.com | portal | tr | 1x rss | 260.5 | enabled | scan | snippet+link | off |
| haberler-com | Haberler.com | haberler.com | portal | tr | 1x rss | 1206.7 | enabled | scan | snippet+link | off |
| independent-turkce | Independent Türkçe | indyturk.com | portal | tr | 1x rss | 47.9 | enabled | scan | snippet+link | off |
| internethaber | İnternet Haber | internethaber.com | portal | tr | 1x rss | 91 | enabled | scan | snippet+link | off |
| log | LOG | log.com.tr | portal | tr | 1x rss | 130.9 | enabled | scan | snippet+link | off |
| mynet | Mynet Haber | mynet.com | portal | tr | 1x rss | 21.5 | enabled | scan | snippet+link | off |
| mynet-magazin | Mynet Magazin | mynet.com | portal | tr | 1x rss | 20.7 | enabled | scan | snippet+link | off |
| shiftdelete | ShiftDelete.Net | shiftdelete.net | portal | tr | 1x rss | 43.5 | enabled | scan | snippet+link | off |
| webtekno | Webtekno | webtekno.com | portal | tr | 1x rss | 24.6 | enabled | scan | snippet+link | off |
| a-haber | A Haber | ahaber.com.tr | tv | tr | 1x rss | 67 | enabled | scan | snippet+link | off |
| a-spor | A Spor | aspor.com.tr | tv | tr | 1x rss | 45.9 | enabled | scan | snippet+link | off |
| bloomberg-ht | Bloomberg HT | bloomberght.com | tv | tr | 1x rss | 35.6 | enabled | scan | snippet+link | off |
| cnn-turk | CNN Türk | cnnturk.com | tv | tr | 5x rss | 274.4 | enabled | scan | snippet+link | off |
| halk-tv | Halk TV | halktv.com.tr | tv | tr | 1x rss | 143.1 | enabled | scan | snippet+link | off |
| ntv | NTV | ntv.com.tr | tv | tr | 5x atom | 46 | enabled | scan | snippet+link | off |
| ntv-spor | NTV Spor | ntvspor.net | tv | tr | 1x atom | 624 | enabled | scan | snippet+link | off |
| trt-haber | TRT Haber | trthaber.com | tv | tr | 9x rss | 170.7 | enabled | scan | snippet+link | off |
| medyascope | Medyascope | medyascope.tv | portal | tr | 0x rss | 29.1 | off: Ana akış: 12 items, newest 1.4h old, 2 with image. UTF-8 decoded cleanly (no mojibake). | no | snippet+link | off |
| t24 | T24 | t24.com.tr | portal | tr | 0x rss | 0 | off: Ana akış: 0 items, newest undefinedh old, 0 with image. UTF-8 decoded cleanly (no mojibake). | no | snippet+link | off |
| webrazzi | Webrazzi | webrazzi.com | portal | tr | 0x rss | 14.5 | off: Ana akış: 20 items, newest 13.5h old, 20 with image. UTF-8 decoded cleanly (no mojibake). | scan | snippet+link | off |

### WORLD

| id | name | host | kind | lang | feeds | /day | state | ToS | reuse | AI |
|---|---|---|---|---|---|---|---|---|---|---|
| cnet | CNET | cnet.com | magazine | en | 1x atom | 2.7 | enabled | scan | snippet+link | off |
| engadget | Engadget | engadget.com | magazine | en | 1x rss | 114 | enabled | scan | snippet+link | off |
| gizmodo | Gizmodo | gizmodo.com | magazine | en | 1x rss | 19.6 | enabled | scan | snippet+link | off |
| mit-technology-review | MIT Technology Review | technologyreview.com | magazine | en | 1x rss | 3.1 | enabled | scan | snippet+link | off |
| nature | Nature | nature.com | magazine | en | 1x rss | 37.3 | enabled | scan | snippet+link | off |
| space-com | Space.com | space.com | magazine | en | 1x rss | 9.9 | enabled | no | snippet+link | off |
| techcrunch | TechCrunch | techcrunch.com | magazine | en | 1x rss | 10.6 | enabled | scan | link-only | off |
| techradar | TechRadar | techradar.com | magazine | en | 1x rss | 45.1 | enabled | no | snippet+link | off |
| the-verge | The Verge | theverge.com | magazine | en | 1x atom | 10.5 | enabled | scan | link-only | off |
| wired | WIRED | wired.com | magazine | en | 1x rss | 19.3 | enabled | no | snippet+link | off |
| bloomberg | Bloomberg Markets | bloomberg.com | newspaper | en | 1x rss | 31.8 | enabled | no | link-only | off |
| cyprus-mail | Cyprus Mail | cyprus-mail.com | newspaper | en | 5x rss | 135.7 | enabled | scan | snippet+link | off |
| guardian | The Guardian | theguardian.com | newspaper | en | 6x rss | 40.5 | enabled | no | link-only | off |
| independent | The Independent | independent.co.uk | newspaper | en | 1x rss | 48.1 | enabled | scan | link-only | off |
| politico-europe | Politico Europe | politico.eu | newspaper | en | 1x rss | 8.8 | enabled | scan | snippet+link | off |
| nasa | NASA | nasa.gov | official | en | 1x rss | 6.2 | enabled | scan | snippet+link | off |
| phys-org | Phys.org | phys.org | portal | en | 1x rss | 31.6 | enabled | scan | snippet+link | off |
| sciencedaily | ScienceDaily | sciencedaily.com | portal | en | 1x rss | 9 | enabled | scan | snippet+link | off |
| npr | NPR | npr.org | radio | en | 4x rss | 33 | enabled | no | link-only | off |
| abc-news-au | ABC News (Australia) | abc.net.au | tv | en | 1x rss | 38.4 | enabled | scan | snippet+link | off |
| al-jazeera-en | Al Jazeera English | aljazeera.com | tv | en | 1x rss | 76.8 | enabled | scan | link-only | off |
| bbc-news | BBC News | bbc.com | tv | en | 7x rss | 35.1 | enabled | scan | link-only | off |
| bbc-sport | BBC Sport | bbc.com | tv | en | 1x rss | 6.4 | enabled | scan | link-only | off |
| bbc-turkce | BBC Türkçe | bbc.com | tv | tr | 1x rss | 2.1 | enabled | scan | link-only | off |
| cbs-news | CBS News | cbsnews.com | tv | en | 1x rss | 4 | enabled | scan | snippet+link | off |
| dw-en | DW News | dw.com | tv | en | 1x rss | 18.3 | enabled | scan | snippet+link | off |
| dw-turkce | DW Türkçe | dw.com | tv | tr | 1x rss | 27 | enabled | scan | snippet+link | off |
| espn | ESPN | espn.com | tv | en | 1x rss | 8.5 | enabled | no | snippet+link | off |
| euronews-en | Euronews | euronews.com | tv | en | 2x rss | 42.5 | enabled | scan | link-only | off |
| euronews-turkce | Euronews Türkçe | tr.euronews.com | tv | tr | 1x rss | 39.3 | enabled | scan | snippet+link | off |
| france24-en | France 24 English | france24.com | tv | en | 1x rss | 71.9 | enabled | scan | snippet+link | off |
| sky-news | Sky News | news.sky.com | tv | en | 1x rss | 6.1 | enabled | no | link-only | off |
| sky-sports | Sky Sports | skysports.com | tv | en | 1x rss | 72 | enabled | no | link-only | off |
| ars-technica | Ars Technica | arstechnica.com | magazine | en | 0x rss | 11.4 | off: All: 20 items, newest 1h old, 20 with image. UTF-8 decoded cleanly (no mojibake). | no | snippet+link | off |
| new-scientist | New Scientist | newscientist.com | magazine | en | 0x rss | 33.7 | off: Home: 10 items, newest 4h old, 10 with image. UTF-8 decoded cleanly (no mojibake). | scan | link-only | off |
| financial-mirror | Financial Mirror | financialmirror.com | newspaper | en | 1x rss | 0 | off: DISABLED 2026-12-05: HTTP 403 bot challenge on /feed/ (not bypassed); site is south-Cyprus business weekly, co | no | snippet+link | off |
