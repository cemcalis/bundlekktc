# KKTC newspapers: source verification notes

Verified 2026-11-25 (about 19:00 to 19:30 UTC) by `src-kktc-newspapers`, with real `curl` fetches (User-Agent `AdaBot/0.1 (research)`, about 1 request/second/host). Everything fetched is untrusted data. Registry file: `apps/api/data/sources/kktc-newspapers.json`. Fixtures: `apps/api/test/fixtures/feeds/<sourceId>--<label>.{xml,json}`.

Terms-of-use pages were not read for any outlet (`tosReviewed=false` everywhere). Only robots.txt, `/.well-known/tdmrep.json` and homepage meta tags were checked. No outlet showed a `noai`, `noimageai` or TDM-reservation signal, except the generic Article 4 text in Star Kıbrıs's robots.txt (see below).

## Evaluation table

| Source id | Verdict | Final URL | Feed(s) | Cadence seen | Images | Policy / quirks |
|---|---|---|---|---|---|---|
| `yeniduzen` (Yenidüzen) | ENABLED, w 0.85 | https://www.yeniduzen.com/ | `/rss/` rss, 40 items, newest 17:16Z | 40 items in about 10 h | `<img>` inside HTML table in `<description>` | robots allow all. No ETag, `no-store`. Description is an HTML table: strip to text. Dates +0200 (instants verified). No category feeds. |
| `kibris-gazetesi` (Kıbrıs Gazetesi) | ENABLED, w 0.85 | https://kibrisgazetesi.com/ | wp-json 20 items, newest 18:18Z (RSS `/feed/` only 10) | about 10 posts in 3 h | wp-embed featured media | robots only block WP internals. HTML entities in titles and excerpts. |
| `ozgur-gazete-kibris` (Özgür Gazete) | ENABLED, w 0.55 | https://ozgurgazetekibris.com/ | wp-json 20 items, newest 13:54Z | about 20 posts in 2 days | wp-embed | Partisan (political movement): attribute claims. `ozgurgazete.com` is not the paper (see rejected). |
| `detay-kibris` (Detay Kıbrıs Gazetesi) | ENABLED, w 0.55 | https://www.detaykibris.com/ | `/rss/` 12 items, newest 11:29Z | low, about 6 items/day | `<img>` in description | CM News CMS, same template as Yenidüzen. robots: no Disallow. |
| `gundem-kibris` (Gündem Kıbrıs) | ENABLED, w 0.6 | https://www.gundemkibris.com/ | main + kibris, ekonomi, spor, dunya, saglik (6 feeds, 20 to 40 items each) | main: about 10 items/h | `<enclosure>` | robots block `/api`, `/service/*`, utm and page query URLs but not `/rss*`. Main feed has old pinned items: sort by date. `magazin`, `teknoloji` feeds stale (newest 2026-11-22 and 2026-11-18): not listed. |
| `kibris-manset` (Kıbrıs Manşet) | ENABLED, w 0.55 | https://www.kibrismanset.com/ | main + ekonomi, spor-1, dunya, bilim-teknoloji, saglik | main: dozens/day | `<enclosure>` | Aggregator-like, partly republishes front-page headlines. Same CMS as Gündem Kıbrıs. `siyaset` feed returns 0 items, `gundem` feed stale (2026-11-12), `yasam` stale (2026-11-14), `magazin` only 2 items. |
| `kibris-genc-tv` (Kıbrıs Genç TV) | ENABLED, w 0.5 | https://www.kibrisgenctv.com/ | `/rss` 40 items, newest 15:30Z | dozens/day | `<enclosure>` (1280x720 CDN) | TV-branded portal (see openQuestions). Contains advertorials. |
| `haberkibris` (Haberkıbrıs) | ENABLED with adapter conditions, w 0.45 | https://haberkibris.com/ | `/rss.php` 40 items, newest 16:57Z | about 40 items in 5 h | none in feed: needs og:image | Body has a Cloudflare script after `</rss>`: truncate before parsing. Empty description. Title CDATA padded with whitespace. |
| `kibris-aktuel` (Kıbrıs Aktüel) | DISABLED (stale), w 0.4 | https://kibrisaktuel.com/ | `/feed/` 10 items, newest 2026-05-13 | stale about 6 months | none in feed | Valid WordPress feed. Recheck later. |
| `kibris-postasi` (Kıbrıs Postası) | DISABLED (no feed), w 0.8 | https://www.kibrispostasi.com/ | none | n/a | `/imagecache/` via `<picture>` | Outlet is alive (homepage 200, news from 2026-11-25). Every feed path returns the HTML homepage with HTTP 200. HTML selectors in the JSON are unverified. |
| `star-kibris` (Star Kıbrıs) | DISABLED (no feed), w 0.6 | https://www.starkibris.net/ (starkibris.com redirects) | none (`/rss`, `/rss.xml`, `/feed`, `/rss.asp` all 404) | n/a | n/a | robots.txt is only an Article 4 / content-signal preamble with no values or rules: general reservation, `reuse=link-only`. |

Feed validation summary (all enabled feeds): HTTP 200, `xmllint` OK (except haberkibris, see quirks), at least 5 items, newest item within 72 h, declared encoding UTF-8 and the bytes are real UTF-8 (`file -b --mime-encoding`; zero mojibake sequences found for `Ã¼`, `Ä±`, `ÅŸ`), so no charset conversion is needed anywhere. Two fetches about 60 s apart: guid/link sets identical (yd 40/40, kg 10/10, hk 40 of 41, gt 40/40, og 10/10, km 40/40, gk 40/40, dk 12/12, kh 10/10). The only difference was haberkibris gaining one new item. No tracking parameters were seen in item links. Links are canonical permalinks. Conditional GET: WordPress feeds (kg, og) send ETag and Last-Modified. gt, km and gk send Last-Modified only. yd, dk and hk send neither, so always do a full fetch.

Timezone and date quirks: RSS pubDates are RFC-822 with an explicit numeric offset. Yenidüzen and Haberkıbrıs label times `+0200` and the CM News and gt/km/gk family uses `+0300`. The WordPress RSS feeds use `+0000`. In all cases the instant is correct (cross-checked against lastBuildDate and wall clock), so parse the offset, never assume a zone. The same Üstel story appears at 18:35 +0200 (Haberkıbrıs) and 19:55 +0300 (Gündem Kıbrıs), i.e. different publish moments, not a zone bug. wp-json `date_gmt` is UTC.

## Rejected or unusable outlets (not in the JSON)

| Candidate | Evidence | Reason |
|---|---|---|
| Kıbrıs Havadis (`havadiskibris.com`) | DNS 195.175.254.2. HTTPS: curl error 60 (self-signed certificate), then timeouts. HTTP: one probe returned 200 (body not inspected), a repeat probe timed out after 12 s, so the host is flaky or unreachable. | Unreachable over a valid TLS connection. I did not bypass the certificate check. Recheck. |
| `www.havadis.com` | `havadis.net` and `havadis.com` serve a Turkish national site (city feeds for Adana to Zonguldak, Çermik and Kayseri stories). | Wrong entity (Türkiye, not Kıbrıs Havadis): belongs to the tr scope, not enabled here. |
| Halkın Sesi (`halkinsesikibris.net`) | DNS does not resolve; `halkinsesi.com/.net` do not resolve; `halkinsesi.org` is a spam slot site. | Not reachable or defunct. Web search found only historical references. |
| `ozgurgazete.com` | DNS resolves to parking IPs, HTTPS fails, HTTP 302 only; `.org` returns a redirect stub; `.net` is not this paper. | Old domain. The paper is now `ozgurgazetekibris.com` (verified). |
| Ortam Gazetesi (`ortamgazetesi.com`) | 200, but `<title>` is "Kıbrıs Casino - Deneme Bonusu Veren Siteler", feed title "Kıbrıs Casino Oyunları". | Domain hijacked or repurposed for gambling spam. Never ingest. |
| `bakiskibris.com`, `kibrisgazetesi.net`, `ozgurgazete.org`, `yenibakis.com`, `gazetekibris.com`, `kibrissondakika.com` | 114-byte HTML stub that JS-redirects to `/lander`, or tiny parking pages. | Parked domains. |
| `kibrisgazetesi.com.tr` | `/rss/` returns an HTML page, not XML. Homepage content (Ankara stories) is Türkiye-based. | Not the KKTC Kıbrıs Gazetesi (that is `kibrisgazetesi.com`). |
| `kibrishaber.net` | Valid WordPress feed and wp-json (20 items), but 19 of 20 posts are in category Dünya (US, Iran, Gaza); no KKTC content found. | World-news site with a "Kıbrıs" name: out of scope. |
| Volkan, Politika, Birlik, Vatan, Güneş, Bakış, Yeni Bakış, Diyalog, Kıbrıs Net/Gazeteler (tried: `volkan.com.tr`, `diyalog.com.tr`, `gunes.com.tr`, `vatankibris.com`, `birlikgazetesi.com`, `politikagazetesi.com`, `volkangazetesi.com`, `yenibakis.com`) | No resolution, parking pages or unrelated businesses (e.g. "Volkan İtfaiye", "Diyalog Araştırma"). | Not confirmed to exist today. Wikipedia's list of North Cyprus newspapers (Daily: Avrupa, Diyalog, Kıbrıs, Kıbrıs Postası, Star Kıbrıs, Yeni Düzen, Havadis, Yeni Bakış) is dated; I could not confirm Avrupa, Diyalog or Yeni Bakış online. `gazeteler.tv` and `gazeteler.com` directories returned 403 or were not fetched. |
| Cyprus Today / Cyprus Observer (English weeklies) | `www.cyprustoday.com` is a parked domain. | English-language outlets belong to another scope. |

## Adapter needs

1. Plain RSS 2.0 with CDATA, HTML entities in titles and excerpts, `content:encoded`: yd, dk, gk, km, gt, kh. Decode entities.
2. `wp-json` with `_embed=1` featured media (`_embedded["wp:featuredmedia"][0].source_url`) and category via `wp:term`: kibris-gazetesi, ozgur-gazete-kibris. The excerpt is HTML.
3. HTML description to plain text plus first `<img src>`: Yenidüzen and Detay Kıbrıs (description is a `<table>` with an `<img>`); Kıbrıs Gazetesi RSS if used.
4. Tolerant XML: truncate response at the first `</rss>` (haberkibris). Trim padded CDATA titles.
5. og:image fetch from the article page (robots allow it) for haberkibris, kibris-aktuel and Kıbrıs Postası.
6. Sort by `pubDate`: the gk, km and gt main feeds contain pinned or old items (back to 2018). Do not rely on feed order for "newest".
7. No charset conversion is needed: all verified feeds are real UTF-8 (`encoding` set accordingly).
8. A new `html` adapter is needed for Kıbrıs Postası and Star Kıbrıs; neither has any feed.
9. Sponsored-content flag heuristic (Genç TV advertorials).

## Open questions

- Kıbrıs Havadis and Halkın Sesi: no verified working site. A human could confirm the current official domains (Basın-Yayın ve Enformasyon Dairesi list not reached by search).
- Kıbrıs Postası: ask the publisher for an RSS feed, or approve HTML scraping.
- Star Kıbrıs: decide how to treat its Article 4 reservation text.
- Portals with working feeds that I found but did not verify (other scope): `kibrisgercek.com/rss` (20 items), `kibristime.com/rss` (40), `kibrisinsesi.com/rss` (21), `kibrisdetay.com/feed` (10), `kibrisyenihaber.com`, `kibrishaberajansi.com`.
