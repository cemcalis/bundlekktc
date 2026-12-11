# English-language sources for KKTC / island-wide (verified 2026-11-25)

Agent: src-kktc-english. Method: curl with `AdaBot/0.1 (research)`, about 1 req/s per host, two fetches about 60+ s apart for stability. Evidence files live in the scratchpad `research/src-kktc-english/`. Registry: `apps/api/data/sources/kktc-english.json`. Fixtures: `apps/api/test/fixtures/feeds/<sourceId>--<label>.xml`.

**Result: 4 outlets enabled (target was 6 - NOT met), 1 verified-but-stale (disabled).** The English-language press based in the north is very thin: only Cyprus Today and the government PIO publish usable feeds. Everything else was parked, stale, blocked or has no feed. Do not pad the list with unverified outlets.

## Evaluation table

| Outlet | Verdict | Final host | Feeds | Cadence seen | Images | Policy notes |
|---|---|---|---|---|---|---|
| Cyprus Today (kktc) | ENABLED, w0.6 | https://cyprustodayonline.com | `/rss/category/news` (main; other categories stale/tiny) | about daily; newest 2026-11-24 | `<enclosure>` (http://, 22 KB-50 KB jpg) | robots: only `/apanel/` disallowed. Terms say content not usable without permission even with attribution (subscriber agreement text) while the site advertises RSS. Risk flagged, see open questions |
| KKTC PIO English (kktc, official) | ENABLED, w0.5 | https://pio.mfa.gov.ct.tr/en/ | `/en/feed/` (WordPress+Polylang) | low: 12 items/17 days; newest 2026-11-23 | none in feed; use og:image | robots only blocks wp-admin. Government press office: attribute statements |
| Cyprus Mail (world, island-wide context) | ENABLED, w0.75 | https://cyprus-mail.com | `/feed/`, `/category/cyprus/feed/`, `/tag/turkish-cypriot/feed/`, `/category/sport/feed/`, `/category/world/feed/` | minutes; newest 2026-11-25 | enclosure + media:thumbnail 640 px | robots `Allow: /`; no TDM file (403); no terms page found |
| Financial Mirror (world, context) | ENABLED, w0.5, review | https://www.financialmirror.com | `/feed/` | 10 items/18 days; newest 2026-11-22 (75 h, borderline) | first img in content (can be avatar) | robots only `/old/` |
| CyprusScene (kktc, blog) | DISABLED (stale) | https://cyprusscene.com | `/feed/` | newest 2026-11-14, about 6 posts/month | none | robots allow all |

Per-feed validation (HTTP 200, `xmllint` OK, UTF-8): Cyprus Mail main 20 items, cyprus 20, turkish-cypriot 20 (newest 2026-11-22), sport 20, world 20; Cyprus Today news 429 items; PIO 12; Financial Mirror 10; CyprusScene 6. Re-fetch after about 1 min: guids identical for Cyprus Mail main/sport, Cyprus Today and PIO. Turkish characters (Ertuğruloğlu, Üstel, Ünal, Kıbrıs) decode correctly as UTF-8 in PIO and Cyprus Today. No tracking parameters (`utm_`) found in links; links are clean canonical URLs.

Rejected Cyprus Mail feeds: `/category/business/`, `/category/lifestyle/`, `/category/cyprus/north/`, `/tag/north-cyprus/` return valid but empty (0 items) RSS. `/sitemap.xml`, `/news-sitemap.xml` and wp-json are 404.

## Rejected / not enabled outlets

| Outlet | Reason (evidence) |
|---|---|
| LGC News (lgcnews.com) | Parked: every path serves a JS redirect to `/lander`; sitemap contains only that URL. Its llms.txt says `Disallow-Training`. No content. |
| North Cyprus Free Press (northcyprusfreepress.com) | `/feed/` exists (3 items) but newest is 2025-03-24 (stale, about 20 months) and robots.txt contains `Disallow: /feed/` (file is malformed, with the rule before the User-agent line; we treat it as disallowed). Mostly property/consumer content. |
| Cyprus Observer (cyprusobserver.com) | Domain redirects to a domain-reseller page (parked/for sale). |
| BRT / Bayrak International (brtk.net) | Cloudflare "Just a moment" challenge (403) on every path; robots has Content-Signal (ai-train=no). Not bypassed. No English feed verified. |
| TAK English (tak.gov.ct.tr) | Site is up (Turkish). Press reports the English service is subscriber-only (launched Oct 2022). No public English feed. |
| Kıbrıs Postası English | No English edition exists (`/en` serves the Turkish page). |
| in-cyprus (in-cyprus.philenews.com) | Cloudflare challenge 403 on home and feeds. Not bypassed. |
| Kathimerini Cyprus / Knews | www host times out; knews.kathimerini.com.cy has no RSS (`/en/feed` returns an HTML app shell). |
| Hürriyet Daily News north-cyprus tag | Feed valid but 4 items, newest 2025-10-06 (stale); Turkey-based, other scope. |
| Cyprus Weekly (cyprusweekly.com) | Parked `/lander` redirect. |
| cyprus-daily.news | Homepage shows "taken offline pursuant to a Court Order" (Limassol district court). Never use. |
| northcyprusinternational.com | Property agency blog, `/feed` returns HTML. Not a newsroom. |
| T-Vine (t-vine.com) | 401 on all paths. |
| Stockwatch (stockwatch.com.cy) | Cloudflare 403. |
| EMU (emu.edu.tr/en) | Has English news pages but no RSS (404 on rss paths, no robots.txt). Possible html adapter later; selectors NOT verified. |
| Near East Univ., Kyrenia Univ. | Cloudflare/403. |
| METU NCC, GAU, CIU | Timeouts or no feed found; not pursued further. |
| TRNC PM/Presidency | basbakanlik.gov.ct.tr 404 on English paths; kktcb.org unreachable. |

## Adapter needs
- Plain `rss` works for all enabled feeds. Namespaces: `dc`, `content:encoded`, `media:` (Cyprus Mail), `atom`.
- Cyprus Today: cap items (feed returns 429 historic items, 315 KB), upgrade `http://` enclosure URLs, no conditional-GET support (no-store, no ETag).
- PIO: strip HTML from `description` (contains `<span class="excerpt-hellip">`), guid is non-permalink `?p=ID`, image only via og:image of the article.
- Cyprus Mail: strip the "appeared first on ..." suffix; use `media:thumbnail` (640 px); honors ETag/Last-Modified.
- Financial Mirror: 1000-char descriptions (truncate to 300), content img may be an avatar so use og:image.
- Date quirks: RFC-822 with mixed `+0200`, `+0300` or `+0000` offsets; parse with offset, store UTC.
- Region: Cyprus Mail and Financial Mirror are `world` with note "island-wide context"; Ada AI labels any translation/summary. They are English, so no translation is needed, but the UI should show the language chip.

## Open questions
- Cyprus Today's terms conflict with aggregation: seek written permission or confirm the public RSS page is sufficient (legal review).
- 6-outlet target missed; more English sources may exist via social-only publishers or Cloudflare-protected sites (BRT, in-cyprus) that need a publisher agreement for feed access.
- Hurriyet Daily News and Turkish dailies with North Cyprus sections belong to the tr-scope agents.
