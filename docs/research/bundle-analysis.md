# Bundle (bundle.app) — baseline analysis

Collected 2026-11-25 by the orchestrator from the public website (`/tr`, `/tr/gundem`, `sitemap.xml`, `robots.txt`) and the App Store record (`docs/research/appstore-bundle.json`, iTunes lookup, TR storefront). **Functionality is our parity target; brand, copy, art and layout are NOT to be copied.**

## Company & store facts
- Publisher: Bundle Haber Bilişim Teknoloji A.Ş. (Istanbul). App Store title "Bundle News: Breaking & Local" (id 830521905, bundle id `co.dwarfplanet.bundle`), v6.9.5, ≈103 MB, iOS 17+, languages EN/FR/DE/ES/TR, rating ≈ 4.64★ from ≈ 67k ratings. 10 iPhone + 10 iPad screenshots (URLs in the JSON).
- Web: Next.js app, locales `/tr` `/en` `/de` (regions Türkiye / Global / Almanya), analytics (GA4 + first-party OpenPanel), ads (Google Publisher Tag + AdSense).
- Social presence: Instagram `bundleapp`, X `bundleapp`, Facebook `bundlenews`, LinkedIn, Slack app. A Turkish Wordle lives on a subdomain; app has "Bundle Games" (DailyWords, Uniwords, Duo).

## Feature inventory (from site + store listing)
1. **Aggregation** of "thousands of sources"; regions TR / Global / DE; categories **Gündem, Bilim & Teknoloji, Finans, Yaşam, Spor** (+ "Öne Çıkanlar", "Tümü").
2. **Bundle AI**: one-tap **summary** ("Özet" pill on every card), **"Bu Haber Neden Önemli?"**, **AI headline rewrite** to defuse clickbait, **AI translation** of foreign news with "see original" link, **"Günün Özeti"** (daily summary you can *listen* to), "Öne Çıkanlar" (what you should know) carousel.
3. **Personalization**: AI Feed (interests + trending + most-read/shared), **My Bundle** (follow publishers, authors, topics).
4. **Breaking news push** notifications.
5. **Search**: news, headlines, sources, authors, topics.
6. **Reader Mode** and **Offline Mode** (already-loaded stories readable offline).
7. **Games** for engagement.
8. Website widgets: **currency ticker** (USD, EUR, JPY, GBP, CNY, RUB, CHF) and **weather** (city) in the header, region switcher, dark/light toggle, QR-code "download the app" promo, "Popüler" side list, relative timestamps ("2 saat"), editorial digest source ("Morning Bundle" — headlines joined by `||`), in-house source "Bundle Studio".
9. Legal/company pages: Hakkımızda, İletişim, Kullanım Koşulları ("K.K."), Gizlilik Politikası, **Künye** (legal notice, required for Turkish sites), advertising contact.

## Web UI structure observed (dark theme default on our browser)
- Desktop: fixed **left rail** (black, rounded) with category links + theme toggle + social icons + footer links; header with hamburger, search ("Haber ve konu ara"), currency ticker, weather chip, "APP" store badges, region selector.
- Main: **"Öne Çıkanlar" carousel** (large image cards, source chip, "Özet" pill, 2–3-line headline, arrows + dots) → **masonry grid (2 columns) of cards** (image, source chip with logo, headline, "Özet" pill, relative time) + right column **"Popüler"** list (source·time, headline, "Özet").
- Sticky bottom "get the app" bubble with QR code.
- URL scheme: `/{locale}/{category}`; story pages are created from posts (sitemap per locale).

## Gaps / weaknesses we exploit
- **No KKTC region, sources, places, or services.** Türkiye-centric; nothing for Turkish Cypriots (TL/GBP/EUR reality, nöbetçi eczane, Kıb-Tek, Ercan, local municipalities, universities).
- **No social distribution tooling** for publishers/pages: no branded story/post cards, no WhatsApp digest text, no OG-per-story previews, no autopilot calendar.
- Summaries are *per article*; no explicit **multi-source story view** with first-reporter, framing comparison, update timeline.
- Ads/promos clutter the web UI; QR bubble blocks content; desktop feed is a plain grid (little editorial hierarchy).
- Little transparency about AI limits, grounding, or sources; no "ask the news".
- No local-language voice/TTS controls described on web; no PWA/offline on web observed.
- Games are generic; no local flavor.

## Parity checklist for Ada (must be ≥ Bundle on every line)
Aggregation • regions • categories • featured carousel • popular • per-card summary • why-it-matters • neutral headline • translation • daily audio digest • personal feed • follow sources/topics • breaking push • search • reader mode • offline • currency/weather widgets • dark/light • legal pages • app-download promo (tasteful, dismissible, remembered).

---

## Bundle's page & SEO machine — forensics (verified 2026-11-25; the owner's key instruction)

Owner's words (translated): *"It doesn't send you to the news source — it opens the news on its own page, and it pushes SEO like a mortar. Replicate that logic exactly. I'll give you the sources; you take the news from them."*

Measured facts (public pages, sample post `…/tr/gundem/<slug>-<UUID>`):
- **One public, indexable page per ingested article**: `/{locale}/{category}/{title-slug}-{UUID}`; slug = transliterated headline + source name. **Slug bug**: the dotless `ı` is *dropped* instead of transliterated (`Kasım`→`kasm`, `Akın`→`akn`) → keyword loss. Ada must do better (`ı→i`).
- **Scale**: one day's sitemap (`/sitemaps/tr/posts-20261124.xml`) holds **20,868 URLs**; **428 daily sitemaps** per locale (`posts-YYYYMMDD.xml`, indexed by `posts-index.xml`, all declared in `robots.txt` with `Allow: /`); `lastmod` = publish time to the second; locales tr/en/de share the same slug + UUID with translated category segments and `hreflang` (+ `x-default`).
- **Head tags**: `<title>` = headline; meta description = headline + source name + relative age + start of excerpt; Open Graph + Twitter `summary_large_image`; self-canonical; no `robots` meta (default index,follow).
- **Rendering weakness**: raw server HTML is a thin shell (~65 visible characters, no h1/h2, no internal links); content, `NewsArticle` JSON-LD (only site-level `Organization`/`WebSite` in raw HTML) and links are injected after hydration. Post HTML is served `Cache-Control: private, no-cache, no-store` (no edge caching).
- **Page content after hydration**: back link, **source name · age · category chip**, share + like counter, **H1 headline**, **"Haberin Özeti"** (AI summary chip + lead), hero image, body ≈ **1,070 characters** (summary-style paragraphs, a sub-heading, a quoted statement) — i.e. a *short own-words rendition, not the full article* — then **"Siteye Git"** button and **"Devamını Oku: <domain>"** link, "Daha Fazla <Kategori>" cards, ~22 internal links, heavy ad inventory (~17 slots/iframes: display + Google vignette interstitial).
- **Outbound links**: `rel="sponsored,nofollow"` + UTM `utm_source=Bundle&utm_medium=referral&utm_campaign=Bundle` (appended twice → malformed query string). Publishers see referral traffic but get no link equity.
- **Images**: re-hosted on their own CDN (`static.bundle.app/news/<uuid>.jpg`), reused for OG.
- **Monetization**: display ads (Google Publisher Tag/AdSense) + GA4 + first-party analytics → SEO traffic → ad revenue.

### What Ada copies (logic) and where it must beat Bundle
| Bundle logic | Ada |
|---|---|
| Card tap opens the news **on its own page**, not the publisher | Same. Cards open Ada pages; publisher is a clearly marked CTA. |
| One indexable page per article, daily sitemaps, hreflang, canonical, OG | Same + **true SSR/ISR HTML** (h1/h2/body/internal links/JSON-LD server-rendered, edge-cacheable), proper `ı→i` slugs, news + image sitemaps, IndexNow, RSS/WebSub. |
| ~1 KB own-words body + AI summary | Same, but grounded multi-source **synthesis**, timeline, key points, source count — more unique value per page (also what keeps Google from classing pages as scraped/thin). |
| Outbound CTA with UTM | Same, UTM done right (`utm_source=ada&utm_medium=referral&utm_campaign=news`), plain `rel="noopener"` (publisher-friendly; configurable). |
| Image re-hosting | Thumbnails via signed proxy/CDN (resized WebP/AVIF) with credit line. |
| Ads everywhere | Ads-ready slots (CLS-safe, flag off by default), `ads.txt`, consent when enabled. |
| Generic national SEO | **KKTC evergreen/programmatic pages** (nöbetçi eczane per district/day, hava durumu, döviz/altın, namaz vakitleri, resmî tatiller, acil numaralar, elektrik kesintisi) — high-intent local queries Bundle does not serve. |
