# KKTC official / institutional sources — verification notes

Verified 2026-11-25 (about 19:00-19:30 UTC) by `src-kktc-official`, with curl (User-Agent `AdaBot/0.1 (research)`, about 1 request/s/host), xmllint and python3. Two fetches of every enabled RSS feed were compared (guid lists identical). Registry: `apps/api/data/sources/kktc-official.json`. Fixtures: `apps/api/test/fixtures/feeds/`.

## Evaluation table

| id | Verdict | Final URL | Feed(s) | Cadence | Images | Policy notes / quirks |
|---|---|---|---|---|---|---|
| tak (agency, w0.9) | enabled, HTML adapter | https://tak.gov.ct.tr/ | none; homepage slider (15 items) | ~20-40/day | CSS `background-image` in slider div | robots allow all; no TDM; no RSS (/feed,/rss 404). Date `dd.MM.yyyy - HH:mm:ss` local, no TZ. Titles sometimes end `....`, contain `&#039;`. ToS not reviewed |
| kktc-enformasyon-dairesi (official, 0.85) | enabled | https://pio.mfa.gov.ct.tr/ | /feed/ RSS2 (WP) | ~6/day (12 items = 2 days) | none in feed (use og:image) | robots wp-admin only; description plain ~140 chars; content:encoded ~1.8k chars (do not store) |
| kktc-milli-egitim-bakanligi (official, 0.75) | enabled | https://www.mebnet.net/ | /rss.xml RSS2 (Drupal) | 3-6/week | first `<img>` inside description | description = full article HTML (~2.3k chars): truncate to 300, never store; links `/node/ID`; guid `ID at https://www.mebnet.net` |
| gazimagusa-belediyesi (municipality, 0.6) | enabled | https://www.gazimagusabelediyesi.org/ | /feed/ | ~3/week, bursty | `<img>` in content (7/10) | titles ALL CAPS; excerpt ~320 chars |
| girne-belediyesi (municipality, 0.6) | enabled | https://www.girnebelediyesi.com/ | /feed/ (`/rss` redirects to it) | ~1/day, newest 7 d old | `<img>` in content (6/10) | .org 301 to .com; ~116 KB per fetch |
| lefke-avrupa-universitesi (university, 0.5) | enabled | https://www.eul.edu.tr/tr/ | /tr/feed/ | ~5/week | `<img>` in content (5/10) | real domain eul.edu.tr; lau.edu.tr unreachable; some empty descriptions |
| arucad (university, 0.4) | enabled | https://arucad.edu.tr/ | /feed/ | ~1/day | `<img>` in content (10/10) | arts/design faculty of Girne American Univ. |
| akun (university, 0.4) | enabled (low-frequency) | https://akun.edu.tr/ | /feed/ | ~2/week, newest 15 d old | `<img>` (3/10) | includes "Münhal" job notices |
| ktff (sports-body, 0.7) | enabled, HTML adapter | https://ktff.org/ | `/haberler` list, 20 cards | several/week (fixtures, board decisions) | `<img>` in card | robots: `Content-Signal: search=yes, ai-train=no, use=reference`; ClaudeBot/Google-Extended etc. explicitly disallowed (AdaBot not). reuse set to headline+link; legal review advised before AI-summarising |
| kibtek (official, 0.6) | **disabled: stale** | https://www.kibtek.com/ | /feed/ | ~1 per 2 months (newest 2026-09-11) | none | tenders/announcements only, not power-cut notices; non-www 404 |
| kktc-cumhurbaskanligi (official, 0.8) | **disabled: stale/placeholder** | https://kktcb.gov.ct.tr/ | /feed/ (1 item from 2022) | none | none | unfinished Kamunet template |
| metu-ncc (university, 0.4) | **disabled: not news-like** | https://ncc.metu.edu.tr/ | /rss.xml | 10 items/30 d but mostly program pages | `<img>` in description | Crawl-delay 10 (honour); English; needs a news-only list adapter |

No outlet showed `noai`/`noimageai` meta tags or `/.well-known/tdmrep.json` (all 404). No outlet's ToS about aggregation was found/reviewed, so `tosReviewed=false` except KTFF (robots content signals read).

Turkish decoding: every verified feed is served and declared as UTF-8; bytes validated with `iconv -f UTF-8` and Turkish titles (ğ ş ı İ ö ü ç) read correctly. No windows-1254 feeds found.

## Rejected / unreachable (notes only)

| Outlet | Result |
|---|---|
| BRT (brtk.net, www) | HTTP 403 Cloudflare "Just a moment..." challenge for curl. Not bypassed (rules). Needs a permission/allowlist conversation with BRT, or a legitimate API arrangement. Highest-value gap in this scope |
| Lefkoşa Türk Belediyesi (lefkosabelediyesi.org) | 403 Cloudflare challenge; not bypassed |
| İskele Belediyesi (iskelebelediyesi.org/.com) | 403 Cloudflare challenge |
| Yakın Doğu Üniversitesi (neu.edu.tr), Final Üniversitesi, Kyrenia/GAÜ-related www.kyrenia.edu.tr | 403 Cloudflare challenge |
| Başbakanlık, Sağlık, Ekonomi ve Enerji, İçişleri (`*.gov.ct.tr`) | Homepages 200 but no RSS (`/feed/`, `/rss` 404, no head link); shared Kamunet CMS. HTML adapters not built (low volume) |
| KKTC Merkez Bankası (kktcmerkezbankasi.org) | 200, no feed, static institutional |
| Yodak (yodak.gov.ct.tr) | Joomla feed `/?format=feed&type=rss` returns valid but empty (0 items); static |
| KTTO (ktto.net) | WordPress feed returns HTTP 500 `wp_die` ("No feed available") |
| DAÜ (emu.edu.tr), UKÜ/CIU (ciu.edu.tr), GAÜ (gau.edu.tr) | 200, no RSS found at common paths; HTML adapters possible later (CIU has `/tr/haberler`) |
| Meclis, Meteoroloji, Eczacılar/Doktorlar Birliği, Güzelyurt/Lefke municipalities, Kıbrıs İlim, Sanayi Odası, KTBF/basketbol/voleybol federations | No working domain found from guesses or search (DNS/connection failures, or `ktbf.org` returned a 114-byte stub). Not verified; need user or search input |
| METU NCC | See table: disabled |

## Adapter needs

1. `html` adapter with selectors, per-feed date format and no-timezone handling (assume `Europe/Nicosia`): TAK (`.carousel-item`; image from inline `background-image: url('…')`, URL contains spaces and non-ASCII, must be percent-encoded; decode HTML entities in titles) and KTFF (`article.ktff-news-card`, date only).
2. Drupal RSS (MEB, METU): description contains the whole article HTML. Sanitize, strip tags, truncate to 300 chars; take first `<img src>` as thumbnail; guid is not a URL.
3. WordPress feeds: use `<description>` for excerpt (strip `[…]`/"The post appeared first" tails if present), first `<img>` in `content:encoded` as image (never persist the body); images often absent (PIO, some municipal items) so fall back to og:image when the article page is allowed by robots.
4. Normalize ALL-CAPS headlines (Gazimağusa) with `toLocaleLowerCase('tr-TR')` sentence-casing, and the AI headline step should handle them.
5. Respect `Crawl-delay: 10` (METU) in the per-host limiter; Cloudflare-challenged hosts must be treated as unavailable (do not retry aggressively).
6. Per-source `ai-train=no` content signal (KTFF) should be modelled as a license flag so the AI module can restrict itself to reference-only use.
7. Low-frequency handling: health checks must not mark municipal/university sources "stale" at the 72 h threshold used for dailies (suggest 21 days for kind in official|municipality|university|sports-body).
