# Competitor teardown: Bundle UX and the North Cyprus landscape

Author: competitor-teardown (senior UX researcher). Collected 2026-11-25 (UTC). Audience: design, mobile, web, social and AI agents building Ada.
Source of truth for scope: `docs/BRIEF.md` (pillars in section 3) and `docs/research/bundle-analysis.md`. This document adds evidence and decisions; it does not copy any Bundle brand asset, copy, art or layout. All descriptions below are words only. No competitor image was copied into the repo.

## 0. Method, evidence and honest limits

| What | How | Evidence / limit |
|---|---|---|
| Bundle mobile UX | Looked at all 10 iPhone store screenshots and the first 4 iPad store screenshots (downloaded at larger size from the same mzstatic CDN paths), plus a headless-Chrome render of `bundle.app/tr` at 390x844 and 1280x800 | **Store screenshots are marketing frames, not a hands-on session.** Dates in them (June 2024) and the stories shown are staged sample content. Gestures, motion, settings screens and the ad load inside the real app could not be observed. Anything not visible is marked "not observed". |
| Reference apps | iTunes Search + Lookup API, TR storefront (US storefront for SmartNews, which has no TR listing) | Counts below are **per storefront**. Example: Inshorts has 6 ratings in TR but 3,061 in US; Google News 503 in TR but 226,131 in US. Compare ratings only within one storefront. No Google Play data was collected. |
| Visual review of competitors | Downloaded and viewed 3-4 store screenshots each for Google News, Inshorts, Ground News, CNN Türk, Mynet Haber, SmartNews (3), and for four KKTC apps (Gözcü Gazetesi, Hermes, Haberin Olsun, ADA Assistant) | Same marketing-frame caveat. |
| KKTC landscape | App Store searches (14 queries, TR storefront), store lookups for 14 KKTC-relevant listings, homepage fetches of 6 local news sites, public Instagram/Facebook page meta tags, RSS pubDate analysis, one web search | Instagram/Facebook post feeds are not readable without login, so **posting cadence on social is only partly observed** (see section 5.5). |
| Politeness | `AdaBot/0.1 (research)` user agent, about 1 request per second per host, 20 s timeouts, no logins, no personal data sent | `brtk.net` returned 403; `kibrisbarispostasi.com` and `havadiskibris.com` did not respond (status 000). Not retried. |

Scratch files (not in repo): `/private/tmp/claude-501/-Users-shift-Desktop-bundlekkt/4febc58d-223a-4b3b-9884-fc9cc6c1218e/scratchpad/research/teardown-*`.

---

## 1. Bundle mobile and web UX teardown

Store facts (from `appstore-bundle.json`): "Bundle News: Breaking & Local", v6.9.5, last update 2026-11-23, 4.64 stars from 67,353 ratings (TR storefront), iOS 17+, about 98 MB, languages EN/FR/DE/ES/TR. Release notes are generic ("bug fixes and performance improvements"), so the store gives no changelog signal.

### 1.1 Screen by screen (iPhone store screenshots 1-10)

| # | Screen | What is visible | UX reading |
|---|---|---|---|
| 1 | Onboarding / brand hero | Dark gradient, thin red outlined rounded "cards" as background texture, one large story card (image, bold condensed headline, small red dot + "BREAKING NEWS" label). | Brand voice is "serious and fast". Red is reserved for urgency and the AI accent. The breaking label is a dot + caps text, not a banner. |
| 2 | Home feed ("For You") | Top bar: hamburger left, horizontal tab strip (**For You, All, News, Technology...**), a filter-sliders icon right. Below: a **"HIGHLIGHTS" horizontal carousel** of large rounded image cards (source logo chip + name, 3-line bold headline, next card peeks). Then a full-width pill **"Bundle AI Today's Summary"** with a red circular headphone button. Then a plain list: headline left (3 lines), small square thumbnail right, a meta row (source in caps, red dot, a reason label such as "FOR YOU"), and two icons at the right (share, AI summarize). | Three-tier hierarchy: carousel, audio entry point, dense list. The "why am I seeing this" label ("FOR YOU", "MOST POPULAR" on iPad) is a small but good transparency touch. Light theme in the app, dark only in marketing frames. |
| 3 | Article + AI summary | Article page: X close top-left, a "clickbait" cursor icon and a menu icon top-right, hero image, headline. A **dark bottom sheet** slides up: "Bundle AI summarizing...", bullet list (2+ bullets of full sentences), a collapse chevron at the sheet top-right and a floating share button at its bottom-right. iPad variant shows a tiny line under the image: "Bundle AI edited this headline" with an info icon. | Summary is a **bottom sheet over the article**, not a separate page: low friction, reversible. The "AI edited this headline" label with an info affordance is the only grounding/transparency UI visible. No source count, no per-bullet attribution, no confidence signal visible. |
| 4 | Interest onboarding | White sheet, X close, big bold prompt, **wrapping chips with plus / check icons** (selected = solid blue, unselected = outline). Topics are broad (News, Technology, Auto, Artificial Intelligence, Event, Apple, Fashion, Health, NASA, World, Science, Art and Culture, Food and Beverage, Cinema, Entertainment, Travel, Finance, SME, Sports). | Standard chip picker. The list mixes categories, brands ("Apple", "NASA") and formats ("Event"), so it reads as unfiltered tag soup. Blue selection color is unrelated to the red brand. No local/place chips. |
| 5 | Daily summary player | Dark full-height sheet: "Bundle AI Today's Summary", large type for the current item (one sentence), next item dimmed below, per-item "Source: X" + blue "View details" link, bottom transport: pause, scrubber, elapsed/total time (03:32 / 04:33), **1x speed** toggle. A circular progress ring beside the collapse chevron. | A podcast-like, text-synced briefing, about 4.5 minutes. Karaoke-style highlighting (current vs dimmed) is the right pattern. Speed control present; sleep timer, skip-by-item, background playback and car mode not observed. |
| 6 | Notifications | Lock-screen mock comparing three alerts for the same event; Bundle's is rewritten as a single clear sentence. Slogan: "Bundle notifications don't bother you." | Positioning against duplicated, shouty alerts. Promise is **rewritten, calm, one per event**. Per-topic controls, quiet hours and caps are not shown (not observed). |
| 7 | Content Store | Title "CONTENT STORE", region pill at top-right (e.g. "INT" with a pin), a large rounded search field ("Search for News, Sources or Topics"), a row of **square publisher tiles with +/check badges**, then **"Packages (19)"** as circular-image cards (Science, Sport, Technology) with add/added buttons, then a "News" list of sources with + buttons. | Strong pattern: one place to follow sources and bundled topic packages. Packages are the mass-market shortcut (follow 10 sources in one tap). The region pill makes locale a first-class choice (Ada can exploit this with districts). |
| 8 | Clickbait explainer | Modal sheet: "Is this headline clickbait?", copy about AI rewriting misleading headlines, plus a **report clickbait** affordance (the cursor icon). | Report button is a feedback loop that doubles as training data. No visible "show original headline" toggle in this frame (the iPad article frame hints the edit is labeled). |
| 9 | Games hub | Three cards (DailyWords, Uniwords, Duo), each with a mini icon, a one-line "new word challenge every day", and a dark pill "Start" button. | Games sit in the same drawer/menu as the feed. Cross-promo of a word game inside a news app. Generic copy repeated on all three cards. |
| 10 | DailyWords gameplay | Wordle-style 5x6 grid, a **Turkish keyboard (ğ, ü, ş, ı, i, ö, ç visible)**, a celebratory "tiles bounce in" overlay, stats and profile icons top-right. | Shows Bundle already ships a Turkish word game with proper keyboard. For Ada this is P2, but a KKTC-flavored word game would be a cheap retention play. |

iPad frames (1, 2, 4, 7): same IA, wider canvas; the feed becomes a 3-up highlights row and a single-column list with a generous left/right margin; the summary sheet is a centered dark panel. No true two-pane layout was shown, so tablet adaptation looks like scaled phone UI (our P2 tablet layouts can beat this).

### 1.2 Cross-cutting findings

- **Navigation model.** Top-tab strip (For You / All / topics) + hamburger drawer + filter icon. No bottom tab bar was visible in the Bundle frames (the Google News and Ground News frames both have one). Games, Content Store and settings live behind the drawer. This keeps the feed maximal but hides the best differentiators (audio, store) behind a menu.
- **Card anatomy (list item).** Source name in small caps + a reason label; 3-line bold condensed headline; small square thumbnail on the right; two ghost icons (share, AI). No time in the iPad list frames (relative time appears on the website), no source count, no cluster badge.
- **AI summary UI.** Bottom sheet, bullets, collapse + share. Strengths: fast, one tap, lives over the article. Weaknesses: no evidence trail per bullet, no stated model limits, no "n sources agree", no feedback thumbs on the summary itself (the report button is only for headlines).
- **Personalization / onboarding.** Interest chips and a Content Store of sources and packages. "For You" is labeled as an AI feed in the store text. The personalization signals are not explained to the user (not observed).
- **Notifications.** Positioned as the product's calm feature; controls not shown.
- **Settings.** Not observed. Store text says feedback lives at Settings > Send Feedback.
- **Games.** Three games, one is a Turkish-keyboard Wordle clone; there is a Wordle link in the website left rail.
- **Ads.** Store frames show none. The website loads Google Publisher Tag and AdSense (per `bundle-analysis.md`). The mobile web render at 390 px shows a sticky bottom "download the app" sheet covering roughly the bottom quarter of the first viewport with a full-width red button, and no close control was visible at that width. The desktop render at 1280x800 shows a dismissible QR bar that overlaps the left rail and the Popüler column.
- **Typography / density / color.** Condensed bold grotesque for headlines (strong, compact, 3 lines max), regular sans for UI; dense list with small thumbnails; dark default on web (near-black panels, a navy-grey card surface, **one red accent**), light theme in the app frames. The look is "newsroom terminal": high contrast, tight, serious. Weakness: small caps meta text and thin grey tab labels (the inactive tabs in frame 2 are light grey on white, which looks below AA contrast; not measured).
- **Gestures.** Horizontal carousel scroll with a peeking next card is visible; everything else (swipe-to-dismiss, long-press, pull-to-refresh, swipe between articles) not observed.
- **Website specifics (from the render).** Fixed rounded left rail with Gündem, Bilim & Teknoloji, Finans, Yaşam, Spor, a **Wordle** entry and a **"Bundle Origins"** entry; header with search, EUR ticker with change arrow, weather chip (İstanbul), APP badges, a region selector (Türkiye); first block is "Bundle AI | Öne Çıkanlar" carousel with an "Özet" pill per card.

### 1.3 Bundle strengths we must at least match

1. One-tap summary with low friction (bottom sheet over the article).
2. A listenable daily summary with text sync and speed control.
3. Rewritten headlines with a report loop.
4. Sources and packages "store" with single-tap follow.
5. Calm notification positioning.
6. Fast, dense feed with a highlights carousel.
7. A Turkish-aware word game for habit.

### 1.4 Bundle weaknesses we can exploit

1. No KKTC region, sources, places or services (already in the baseline).
2. AI is a black box: no source count, no per-bullet evidence, no limits statement.
3. Per-article, not per-event: no cluster view, no first-reporter, no framing comparison.
4. Key differentiators hidden behind a hamburger; no bottom tab bar visible.
5. Sticky app-install interstitial on mobile web, ad scripts on web.
6. Onboarding chips are an unstructured tag list; no places; no source-level muting shown.
7. Tablet is scaled phone UI.
8. No social distribution tooling for publishers or users beyond native share (baseline).

---

## 2. Reference app set (TR storefront unless noted)

Data from the iTunes Lookup API on 2026-11-25. "Upd" = `currentVersionReleaseDate`.

| App | Rating (count) | Upd | Size / iOS | Key features (from description or screenshots) | What to learn |
|---|---|---|---|---|---|
| **Bundle** (TR) | 4.64 (67,353) | 2026-11-23 | 98 MB / 17.0 | AI feed, summaries, clickbait rewrite, daily audio summary, store, offline, games | The benchmark. |
| **Google News** | 4.25 (503) [US 4.57 (226,131)] | 2026-11-23 | 177 MB / 17.0, 45 languages | "Your briefing" with weather chip, numbered top stories, **Full coverage** (multi-source story view), Local news with multiple locations, For you / Headlines / Following / Newsstand bottom tabs | Gold standard for story clustering and a **bottom tab bar**; numbered stories; "Full coverage of this story" button on a card. |
| **Inshorts** | 4.83 (6) [US 4.53 (3,061)] | 2026-11-18 | 143 MB / 17.0 | 60-word summaries, full-screen swipe cards, **Daily Ritual** (streak + badges), **Timelines** (chronological story updates), Finance feed with watchlist, "tap to read the original" | The model for the swipe "Kısa Haber" mode, streaks and timeline view. Streak and badge gamification must be opt-in for us. |
| **SmartNews** (US) | 4.62 (929,241) | 2026-11-24 | 218 MB / 17.0 | Colored channel tabs (Top, Local, Following...), one-tap translate, rewards points, local and weather, 4,500+ publishers, 5-tab bottom bar (Home, Rewards, Search, Notifications, Profile) | Publisher discover grid with follow plus; **points/rewards are a dark-pattern risk** for us. |
| **Flipboard** | 4.59 (5,705) | 2026-11-12 | 170 MB / 15.0, 11 languages | Magazine-style flip layout, topic follows, "add local content", user magazines, Explore tab | Visual polish and editorial layout; weak on clustering. |
| **Ground News** | 4.59 (163) | 2026-11-23 | 97 MB / 17.6 | Per-story panel: coverage count (e.g. "679 sources"), bias, factuality, ownership; **Blindspot** feed; polarized-coverage headline comparison; bottom tabs Briefing / Explore / Following; subscription | Best-in-class transparency UI. Their source-count and "what happened" pattern is exactly the Ada "demet" idea. We must not rate political bias for KKTC outlets (too sensitive, section 6). |
| **BBC: World News and Stories** | 4.23 (1,169) | 2026-11-19 | 112 MB / 16.4 | Stories, live coverage, radio, podcasts, video, breaking alerts, save, share to WhatsApp/Facebook, audio with sleep timer | Trust through provenance (BBC Verify); audio controls (sleep timer). |
| **The Guardian** | 4.83 (1,439) | 2026-11-23 | 207 MB / 18.0 | Premium editorial app, top rating in set | Rating ceiling is reachable with craft and fewer gimmicks. |
| **Hürriyet** | 3.88 (9,087) | 2026-11-13 | 149 MB / 15.6, 2 languages | Swipe between articles, text size, columnists, "Super App" utilities | Trend: news apps bolt on utilities. |
| **Sabah** | 4.30 (7,987) | 2026-10-10 | 170 MB / 15.0 | Prayer times, road status, weather, columnists, push | Same utility bundle as Hürriyet. |
| **Habertürk** | 3.66 (3,274) | 2026-11-16 | 96 MB / 15.6 | Favorites, push, most read, most commented, live TV/radio | Old-school; description is English and thin. |
| **CNN Türk** | 4.15 (5,267) | 2026-11-14 | 132 MB / 16.0 | Fully rebuilt app, chips (Bugün, Son Dakika, Türkiye, Videolar), live broadcast in a mini-player while browsing, finance strip (Dolar, Euro) under the hero, bottom tab bar with a raised center TV button | Currency strip placement, in-app mini-player; text-size + share buttons in the article header. |
| **NTV** | **1.89 (705)** | 2026-11-13 | 43 MB / 16.0 | Push, live TV, NTV Para (FX/gold), "Benim Sayfam" personalization, text size | **Lowest rating in the set** after a redesign: cautionary tale (personalization and finance did not save it). |
| **Sözcü** | 3.00 (2,088) | 2026-10-12 | 64 MB / 15.0 | Columnists, FX/gold, live scores, astrology | Content-farm drift (astrology, etc.) correlates with low ratings. |
| **Cumhuriyet** | 4.48 (2,590) | 2026-04-16 | 35 MB / 13.0 | Newspaper app | Not updated in 7 months. |
| **TRT Haber** | 3.28 (369) | 2026-10-16 | 7 MB / 17.6 | Thin wrapper of the website | State broadcaster, minimal product. |
| **Anadolu Ajansı** | 3.94 (691) | 2026-10-01 | 57 MB / 16.4 | Agency feed, live, photos | Agency content, not a consumer product. |
| **Mynet Haber** | **4.50 (60,081)** | 2026-11-20 | 113 MB / 15.0, 10 languages | "Mynet'in Sesi" audio headlines, **AI "Haber Özeti" (5 bullets, "created with AI")**, text size, read-aloud, night mode, "Sana Özel" hub (weather, prayer times, games), live scores, finance tiles (dolar, euro, altın, BTC, BIST) | The strongest **Turkish incumbent**: already has AI summary, audio and a utilities hub. Proves the market accepts all three, and sets the Turkish bar. |
| **Ensonhaber / Son Dakika** | 4.19 (92,051) / 4.47 (114,863) | Nov 2026 | 37 MB / 59 MB | Comments + membership; chronological "latest first" list with 2 list designs | Simple chronological lists with huge install bases: **speed and simplicity win volume**. |

Screenshots viewed and described for the 5 most relevant apps (Google News, Inshorts, Ground News, CNN Türk, Mynet Haber), plus SmartNews:

- **Google News**: white UI, "Your briefing" header with a weather pill and date, numbered top stories (1., 2., 3.) with a large first card then thumbnail rows, publisher wordmark above each headline, a `...` overflow on every item, a "Full coverage of this story" outlined button, a bottom tab bar with four labeled tabs. Takeaway: clustering is expressed as one outlined button, not a heavy UI.
- **Inshorts**: full-bleed image on top, bold headline, 60-word body, a thin "Tap to know more" footer; top tabs My Feed / Daily Ritual / Finance / Insights / Timelines; timelines screen is a vertical dotted spine with timestamps and thumbnails per update. Takeaway: our update timeline can be this lightweight.
- **Ground News**: a four-tile stat grid under the headline (Coverage count with source logos, Bias bar, Factuality ring, Ownership ring), a "What Happened" paragraph, Blindspot cards with a two-segment bar and "74 Sources". Takeaway: a **source-count row** is the cheapest credibility signal.
- **CNN Türk**: dark theme, chip row, large "Özel Haber" slide with pagination dots, a blue Finans strip with currency chips (rate and percent change in green/red), bottom bar with raised TV button, lock-screen alerts that mix an urgent alert with a scheduled bulletin ("İşte 16:30 CNN Türk Bülteni"). Article page shows publish and last-updated times, a text-size icon and share in the header, and a source line ("Kaynak: HABER MERKEZİ"). Takeaway: **"Son Güncelleme" in the article header** is good practice.
- **Mynet Haber**: header with hamburger and a mail icon, a tab strip (Gündem, Magazin, Spor, Finans, Sağlık, Kadın), an audio-headlines player strip, finance tiles block, five-icon bottom bar (Gündem, Express, Sana Özel, Canlı Skor, myMani), "Sana Özel" hub with favorite shortcuts (Canlı Skor, Hava Durumu, Namaz Vakitleri, Mynet'in Sesi), a games grid (Sudoku, 2048, Tic Tac Toe...). Article frame has a row of four pill buttons (summary, text size, read aloud, save) and a black "Haber Özeti" sheet with numbered bullets. Takeaway: **an action row under the headline** (summary / text size / listen / save) is discoverable; but the amount of utility surface shows how a news app turns into a cluttered super-app.

---

## 3. Pattern library: adopt / improve / avoid

| Pattern | Seen in | Verdict | Ada decision |
|---|---|---|---|
| Bottom sheet summary over the article | Bundle, Mynet | **Adopt, improve** | Sheet shows 3 bullets + "n kaynağa göre", an evidence drawer per bullet (which source title/excerpt it came from), "Orijinali oku" button pinned in the sheet, thumbs up/down. |
| "AI edited this headline" label + info | Bundle (iPad frame) | **Adopt, improve** | Always show a toggle "Orijinal başlık / Tarafsız başlık", not a hidden label. |
| Report clickbait button | Bundle | Adopt | Becomes "Başlık sorunlu mu?" with 3 reasons; feeds the headline-quality eval set. |
| Highlights carousel with peeking card | Bundle, Mynet, CNN Türk | Adopt, limit | Max 6 cards, no autoplay, dots plus swipe, respects reduced motion. |
| Daily audio summary with synced text | Bundle, Mynet | **Adopt, improve** | On-device TTS (tr-TR), speed 0.75-2x, sleep timer, skip by item, background playback, lock-screen controls, auto-generated "Sabah / Akşam" editions. |
| Sources + Packages store | Bundle, SmartNews | Adopt, localize | Packages like "Lefkoşa Günlüğü", "Spor Kıbrıs", "Üniversite", "Ekonomi ve Döviz" (KKTC-first). |
| Interest chips onboarding | Bundle | **Improve** | 3 steps max, skippable: (1) district/city chips, (2) topic chips (from section 13 taxonomy only), (3) optional notifications. Chips always grouped (Yer / Konu / Kaynak). |
| Bottom tab bar | Google News, Ground News, SmartNews, CNN Türk, Mynet | **Adopt** (Bundle lacks it) | See section 8. |
| Full coverage / story page | Google News, Ground News | **Adopt, improve** | "demet" page: source count, first reporter, headline comparison, update timeline. |
| Update timeline | Inshorts | Adopt | Timeline inside the story page, collapsed after 3 items. |
| Swipe full-screen short news | Inshorts | Adopt (P1) | "Kısa Haber" mode, vertical swipe, one card per story, progress count, never infinite (end-of-feed "Bugünlük bu kadar"). |
| Streaks and badges | Inshorts | **Avoid default** | Offer an opt-in "Günlük özet" habit card without loss-aversion messaging; no streak shaming. |
| Points / rewards for reading | SmartNews | **Avoid** | Gamified reading incentives encourage empty clicking and conflict with publisher-friendly stance. |
| Source count / transparency panel | Ground News | Adopt, restrain | Show count, first reporter, source list. **No bias or factuality scoring of KKTC outlets** (political sensitivity, section 6). Publisher ownership info can be a neutral fact page. |
| Currency strip under the hero | CNN Türk, Mynet | Adopt, improve | KKTC strip: GBP, EUR, USD, gold in TL with change arrows, sourced and time-stamped; tap opens Rehber. |
| Weather pill in header | Google News, Bundle web | Adopt | City-aware, tappable, sunrise/UV optional. |
| Article action row (summary / text / listen / save) | Mynet | **Adopt** | Identical four actions, with tooltips and accessible names. |
| Last-updated in article header | CNN Türk | Adopt | "Güncellendi 14:32" on story pages. |
| Mini-player while browsing | CNN Türk, BBC | Adopt for audio digest | Floating bar above the tab bar. |
| Sticky app-install interstitial | Bundle web | **Avoid** | One small dismissible, remembered banner, never covering content, only after 2 visits. |
| Super-app utility sprawl (astrology, 2048, sudoku, shopping) | Mynet, Sözcü, Sabah | **Avoid** | Utilities stay local and useful (Rehber). Games P2 and behind Rehber/Daha fazla. |
| Comments and membership | Ensonhaber | Avoid (out of scope per BRIEF) | No UGC. |
| Colorful category tabs | SmartNews | Avoid | One accent color; category identity via icon + label. |

---

## 4. KKTC competitive landscape

### 4.1 Mobile apps serving Turkish Cypriots (App Store TR storefront, 2026-11-25)

| App (developer) | Type | Rating (n) | Released / last update | What it does | Weaknesses |
|---|---|---|---|---|---|
| **Hermes: Cyprus News** (UZAI LLC) | News aggregator | 5.0 (5) | 2026-08-20 / 2026-09-18 | **Closest direct competitor.** Both sides of Cyprus (Cyprus Mail, Politis and Turkish Cypriot titles) in one neutral feed; TR/EL/EN; multi-source clustering; "How did the other side see it?"; breaking alerts; daily digest; read-aloud (premium); word puzzle; "Cyprus Today" with **TRNC Central Bank official rates** and on-duty pharmacies by district; no account, hashed IPs; **premium $2.99/mo or $24.99/yr**, 7-day trial | Brand new, 5 ratings. Cross-community framing is politically loaded for many Turkish Cypriots. Audio behind a paywall. UI in screenshots is English-first (EN switch visible). No social tooling, no KKTC place model beyond pharmacies. |
| **Gözcü Gazetesi** (Blunet Yazılım Ltd. Şti.) | KKTC news aggregator + services | 0 (0) | 2025-11-04 / 2026-11-17 | KKTC / Güney Kıbrıs / Türkiye / dünya news chips, push per category, search and tags, **nöbetçi eczane, 6-city 5-day weather, döviz and altın (USD, EUR, GBP, gram gold), namaz vakitleri, gazete manşetleri, league tables**, dark mode, text size, offline last-loaded news, no account | No ratings yet; looks like a single-brand red news UI; no AI, no clustering, no audio, no social features; same developer also publishes "Ada Kıbrıs" (tourism guide). **It already covers most of Ada's Rehber basics**, so Rehber alone is not a moat. |
| **ADA - North Cyprus Assistant** (Berke Oustoun) | Expat / visitor guide | 4.6 (10) | 2026-07-22 / 2026-11-21 | Welcome guide (borders, embassies, driving, holidays, airports), bus routes, duty pharmacies, clinics, home services, accommodation, beaches, pets, jobs, FX; 9 languages; map | **Name collision risk with "Ada"** (see section 9, question 1). Not news. Directory-style content, tile grid. |
| **Ada Kıbrıs** (Blunet) | Tourism guide | 0 (0) | 2025-05-03 / 2025-10-23 | Places, events, favorites, TR/EN/RU/AR | Another "Ada Kıbrıs" name in the store. |
| **Haberin Olsun - KKTC** (Mehmet Hasan İlkbahar) | Utilities / community | 0 (0) | 2026-09-01 / 2026-09-01 | Official **electricity and water outages** in one list, **border-gate traffic and wait time for 7 gates**, community reports ("Geldi / Gelmedi"), map, duty pharmacies per district, Ercan flights, Central Bank rates, emergency numbers; ad-free, no tracking; English-only listing | Brand new, no ratings. **Validates the Rehber demand: outages and border queues are what people actually need.** Crowd-sourced reports need moderation. |
| **KKTC Döviz Kurları** (Doğuş Alaçan) | FX comparison | 0 (0) | 2026-11-20 | GBP/EUR/USD buy/sell across banks and exchange offices, calculator, branch finder | No ratings; narrow. |
| **Turkcell North Cyprus** (Kıbrıs Mobile Telekomünikasyon) | Telco self-service | 4.5 (23,534) | 2026-11-10 | Account and bill management | Not news, but proves a **KKTC-specific app can sustain 23k ratings** and shows the installed base. |
| **My Vodafone (TRNC)** | Telco | 3.4 (1,390) | 2026-11-13 | Account management | Same as above. |
| **Yenidüzen** (third-party dev) | Single newspaper | 4.3 (4) | 2011 / 2024-03-01 | Newspaper wrapper | Not updated for 20 months. |
| **Detay Kıbrıs Gazetesi** | Single newspaper | 4.5 (4) | / 2018-05-27 | Wrapper; web search says it lists pharmacies, weather and headlines | Abandoned (last update 2018). |
| **Kıbrıs Genç TV** | TV | 5.0 (3) | / 2023-03-11 | Live TV, headlines | Stale. |
| **BRT (Bayrak RTÜK)** | State broadcaster | 3.6 (14) | 2014 / 2025-01-06 | Live stream, replay, news | Updated once in 2025; third-party developer ("Near East Technology"). |
| **HaberKıbrıs.com** | Single site wrapper | 3.8 (19) | 2017 / 2025-07-28 | Site wrapper | Minimal. |
| **Kıbrıs Haber** (kibrishaber.com wrapper) | Single site | 5.0 (1) | 2026-11-19 / 2026-11-23 | Headlines, columnists, read later, offline text | Just launched. |
| **KKTC e-Devlet** (official) | Government services | 4.6 (5) | 2025-04-20 / 2025-10-30 | Official procedures | Not news; official, few ratings. |
| **LTBOnline** (Lefkoşa Türk Belediyesi), **Mağusa Online** (Gazimağusa Belediyesi) | Municipal | 4.0 (23) / new | Nov 2026 | Municipal services | Municipal sources for the ingest registry. |
| **Duty-pharmacy apps** (about 8 listings: KKTC Nöbetçi Eczaneler, Cyprus Duty Pharmacies, North Cyprus Pharmacies, etc.) | Single-purpose | 3.0-5.0 with n of 2-13 | 2024-2026 | Pharmacy lookup | Fragmented, tiny ratings, no trust signals. Proves demand; leaves room for a trusted, sourced, dated list. |
| **Classifieds** (101evler 3.1 n=29, KKTC Al Sat, KKTCar, Bulkıbrıs, İlancık, Gurgura, KKTC Bul, ilanKKTC...) | Marketplaces | mostly n under 20 | 2021-2026 | Buy/sell/rent/jobs | Highly fragmented. **Out of scope per BRIEF** (no UGC/payments); link out only if ever. |

Key observations:

1. **No KKTC news app has meaningful rating volume.** The best news-specific KKTC listings have under 20 ratings; the only KKTC-specific app with real scale is a telco (23,534). The category is open but unproven, so distribution (social, WhatsApp) matters more than store ranking.
2. **Two aggregators with KKTC utilities appeared in the last 14 months** (Gözcü Gazetesi, Hermes) plus a utilities app (Haberin Olsun). Ada's "KKTC-first + Rehber" idea is not unique anymore; the moat must be the combination (clustering and grounded AI, social engine, craft, trust).
3. **Local pharmacy, FX and outage data is a repeated, validated need.** Haberin Olsun even specifies 7 border gates and Kıb-Tek-style outage cards.
4. **Single-newspaper wrapper apps are mostly abandoned** (last updates 2018, 2023, 2024). Local publishers do not invest in apps; their audience is on Facebook and Instagram (next section).
5. **Both "Ada" brand collisions exist in the store** (ADA - North Cyprus Assistant, Ada Kıbrıs). Brand is config-driven, so the name can change without code changes.

### 4.2 Web properties (home pages fetched 2026-11-25)

| Site | HTTP | Observed |
|---|---|---|
| kibrispostasi.com | 200 | Google Publisher Tag present, no push SDK on the home page, one WhatsApp reference; links to Instagram `kibrispostasi`, Facebook `Kibrispostasi`, X, YouTube. No RSS `<link>` found. |
| yeniduzen.com | 200 | RSS at `/rss/` (41 items spanning 11.3 h on 2026-11-25, about 3.6 items/h), ad scripts present, many local-advertiser Facebook links in markup. |
| kibrisgazetesi.com | 200 | WordPress feed at `/feed/` (10 items, about 3.4 items/h in the window sampled), OneSignal web push, ad scripts, **homepage embeds Instagram reels** (6 embedded, see 5.5). |
| gundemkibris.com | 200 | OneSignal present, **WhatsApp share references ~33 on the home page**, ad scripts, Instagram `gundemkibrisgazetesi`. |
| haberkibris.com | 200 | `rss.php` exists but is **not well-formed XML** (parser error at line 334), ad scripts including DoubleClick references. |
| kibrisgenctv.com | 200 | Ad scripts; Instagram and Facebook links. |
| brtk.net | 403 | Blocked to our bot; needs a courtesy check before any ingest. |

This is only a home-page scan. Feed verification belongs to the sources agent; I note only what it means for UX: every site has ad scripts, two have push, and RSS quality varies, so some items will arrive without images or clean excerpts and the card must degrade gracefully (section 7, pitfall 10).

---

## 5. How local news distributes on Instagram, Facebook and WhatsApp (public observation only)

### 5.1 Audience scale (public page meta tags, 2026-11-25)

| Page | Instagram followers (posts) | Facebook followers |
|---|---|---|
| Kıbrıs Gazetesi (`@kibris.gazetesi`, Kıbrıs Medya Grubu: newspaper, TV, FM) | **230K (76K posts)** | not fetched |
| Kıbrıs Postası (`@kibrispostasi`) | 96K (24K posts) | **271,284** |
| Gündem Kıbrıs (`@gundemkibrisgazetesi`) | 41K (5,799 posts) | not fetched |
| Kıbrıs Genç TV (`@kibrisgenctv`) | 31K (19K posts) | 93,938 |
| Yenidüzen (Facebook page `yeniduzen.kibris`) | not fetched | 102,450 |

Interpretation: follower counts are rounded and public; post totals imply **very high posting volume** (tens of thousands of posts). Facebook reach (270K for the biggest page) is large compared with the island's population, so **Facebook is the primary news channel for a large share of the audience, Instagram second**. Population figures were not researched here, so the "large share" claim is relative, not quantified.

### 5.2 Formats (inferred from page bios, site embeds and homepage markup)

- **Instagram**: bios are plain ("doğrudan haber", "Gündemi bizden takip edin"); one outlet embeds **Reels on its own homepage**, so video/reels are an active format for at least the largest page. Post-type mix (static vs carousel vs story) could not be observed without login. I make no claim about it.
- **Facebook**: link posts with the site's OG image are the default pattern for Turkish publishers; I could not view posts, so this is **not verified** for KKTC pages beyond the fact that their sites expose `og:image` (confirmed in all fetched home pages).
- **WhatsApp**: sites expose WhatsApp share buttons (Gündem Kıbrıs has many references); **no WhatsApp Channel links were found on the six home pages** (regex search for `whatsapp.com/channel/`). That suggests WhatsApp Channels are an under-used format by local publishers, but absence on a home page is weak evidence.

### 5.3 Cadence (what could be measured)

- Source RSS rates: Yenidüzen about 3.6 items/h, Kıbrıs Gazetesi about 3.4 items/h (single-day samples).
- Instagram: Kıbrıs Gazetesi's homepage embeds 6 reels whose **shortcode-derived timestamps** (decoded from the Instagram media ID; inferred method, not an official API) fall between 11:43 and 15:01 UTC on 2026-11-25, i.e. about **6 reels in 3.3 hours** at the time of sampling. Treat as one data point.
- Push: OneSignal web push is present on at least two sites.

### 5.4 Implications for the Social Distribution Engine

1. Facebook-first: link previews (OG 1200x630) must be flawless; a clean per-story OG is already the cheapest win.
2. Instagram needs **vertical video-like motion** or high-contrast carousel cards; our satori cards (static) can complement but not replace reels. Optional: simple animated "ken burns" or text-reveal MP4 export is a P2 stretch.
3. WhatsApp: no local publisher has a visible Channel; **an Ada channel plus a `*bold*`-formatted digest** is an open lane. Respect WhatsApp's opt-in rules (BRIEF P2).
4. Volume is high but sameness is higher; a **calm, scheduled, branded cadence** (morning, evening, breaking only) stands out against 30-posts-an-hour accounts.

### 5.5 What was not observed

Post engagement rates, hashtag usage, posting hours on Facebook, story formats, comments tone, and any paid promotion. These need a logged-in or API-based audit and are explicitly out of scope here.

---

## 6. Ada can be clearly better: 25 testable improvements

Impact and effort are 1-5 (5 = highest impact / highest effort). Pillars refer to BRIEF section 3: 1 KKTC-first, 2 Social engine, 3 Better AI, 4 Story clustering, 5 Rehber, 6 Craft, 7 Publisher-friendly, 8 Operable.

| # | Improvement | How to test it (acceptance) | Impact | Effort | Pillar |
|---|---|---|---|---|---|
| 1 | **KKTC region + district selector as first-run step and header pill** (Lefkoşa, Girne, Gazimağusa, Güzelyurt, İskele, Lefke) | A new user sets a district in 2 taps; feed, weather, pharmacies and outages reflect it; district stored locally | 5 | 2 | 1 |
| 2 | **Story ("demet") page** with source count, first reporter, headline comparison and update timeline | Cluster with 4+ sources shows all four blocks; first reporter shown only when timestamps confirm; manual QA on 20 clusters | 5 | 4 | 4 |
| 3 | **Evidence drawer on every AI summary bullet** (which source title/excerpt supports it) | Each bullet links to at least one supplied source; unit test fails if a bullet has no supporting source id | 5 | 3 | 3 |
| 4 | **Neutral headline with a permanent "Orijinal başlık" toggle** (not a hidden label) | Toggle visible on card and story; state persists; screenshot test | 4 | 2 | 3 |
| 5 | **Refuse-when-thin AI**: if evidence is under threshold show "Yeterli kaynak yok" instead of a summary | Eval set of thin clusters: 0 summaries generated below threshold | 4 | 2 | 3 |
| 6 | **"Haberlere Sor"** grounded Q&A over the day's clusters, with citations | 20 benchmark questions: every answer cites cluster ids; unanswerable questions are declined | 4 | 4 | 3 |
| 7 | **Daily audio briefing (Sabah and Akşam editions)** with synced text, 0.75-2x speed, sleep timer, skip by item, background and lock-screen controls | Plays offline after prefetch; speed and skip work; reduced-motion and VoiceOver pass | 5 | 3 | 3, 6 |
| 8 | **Share cards for IG Story, IG/FB portrait, square, OG** generated per story, with correct Turkish glyphs | Render test shows ğ ş İ ı ç ö ü correctly in all four sizes; file sizes under platform limits | 5 | 3 | 2 |
| 9 | **WhatsApp-formatted digest** (`*bold*`, emoji-light, link per item) with one-tap copy and share | Digest pasted into WhatsApp keeps formatting; length under message limit; manual check | 5 | 2 | 2 |
| 10 | **Autopilot calendar with approval queue** (morning, evening, breaking, services card, weekly recap); dry-run default | Queue shows scheduled items; nothing publishes without the flag; sensitive items blocked | 4 | 4 | 2, 8 |
| 11 | **Short links with UTM and click analytics per channel** | Each shared story gets a link; clicks counted per channel without personal data | 4 | 2 | 2, 8 |
| 12 | **Rehber hub**: pharmacies by district with "last verified" time, FX with GBP/EUR emphasis, outages, prayer times, holidays, emergency numbers | Each card shows source and timestamp; stale data shows a warning; works offline from last fetch | 5 | 4 | 5 |
| 13 | **Border-gate and outage cards** (as Haberin Olsun demonstrates demand), best effort, labeled "resmi" vs "topluluk" if ever added | Only official data in v1; each item has source and time; graceful empty state | 3 | 4 | 5 |
| 14 | **Bottom tab bar with five destinations** and thumb-reach primary actions (section 8) | Task test: reach Rehber, search, saved in one tap from anywhere | 4 | 2 | 6 |
| 15 | **"Kısa Haber" swipe mode** with a finite end ("Bugünlük bu kadar") | 15 cards max per session by default; no infinite scroll; progress indicator | 3 | 3 | 6 |
| 16 | **Notification contract**: max 3 pushes/day by default, one per story cluster, quiet hours 23:00-07:00, per-topic and per-district controls, no marketing pushes | Counter test: simulated busy day never exceeds the cap; update to same story replaces, not duplicates | 5 | 3 | 6 |
| 17 | **Source-level controls**: mute source, mute topic, "daha az böyle", visible "neden gördüm" label on each card (like Bundle's reason label, but with real reasons) | Mute removes items within one refresh; label text is true for 20 sampled cards | 4 | 3 | 6 |
| 18 | **Offline-first**: last feed + last audio edition + Rehber snapshots with clear "çevrimdışı, son güncelleme 08:12" state | Airplane-mode test shows content and states; no spinners without timeout | 4 | 4 | 6 |
| 19 | **Typographic craft for Turkish**: correct i/İ casing, no all-caps for long text, 3-line headline clamp with hyphen-safe wrapping, size control (4 steps) | Tests for tr-TR casing; screenshot at 390 px with long Turkish headlines; text size persists | 3 | 2 | 6 |
| 20 | **Accessibility to WCAG 2.2 AA**: 44 pt targets, AA contrast in light and dark, VoiceOver/TalkBack labels, reduced motion | Automated contrast check on tokens + manual screen reader pass of 5 core flows | 4 | 3 | 6 |
| 21 | **Honest AI labels and limits page**: "AI özeti", source count, model-limits sentence, how to report an error | Label appears on 100 percent of AI surfaces; limits page linked from sheet footer | 3 | 1 | 3, 7 |
| 22 | **Publisher-friendly cards**: prominent "Haberin orijinalini oku", source logo/attribution, no body text, `/yayinci-basvuru` and takedown within 24 h | Link visible above the fold on story page; takedown drill purges in under 24 h | 4 | 2 | 7 |
| 23 | **Light web: no sticky interstitials; install banner only after the second visit, dismiss remembered** | LCP under 2.0 s on mid 4G; no layout shift from banner; dismissal persists | 3 | 1 | 6 |
| 24 | **Election and sensitive-topic mode**: attribution-first wording ("X'e göre"), no endorsements, no auto social posting for private-individual crime/obituary; sensitive label on graphic items | Prompt eval set of 30 politically loaded clusters: zero loaded terms; sensitive items never in autopilot queue | 5 | 3 | 3, 7 |
| 25 | **Admin health and source quality board** (feed age, item counts, failures, AI cost) so broken feeds like malformed RSS are caught | Board lists last success per source; a corrupted feed raises an alert within 2 intervals | 3 | 3 | 8 |

Highest value for lowest effort (impact 4-5, effort 1-2): #1, #4, #5, #9, #11, #21, #22, #23, plus #8 and #14 with moderate effort.

---

## 7. The 12 most harmful UX pitfalls in news apps (and Ada's rule for each)

| # | Pitfall | Evidence in this teardown | Ada rule |
|---|---|---|---|
| 1 | **Ad clutter and layout shift** | Every KKTC home page loads ad scripts; Bundle web uses GPT and AdSense | Only labeled "Sponsorlu" local slots, fixed height reserved, no interstitials, no in-article inserts. |
| 2 | **Sticky install walls on mobile web** | Bundle mobile render has a large bottom sheet with a full-width button | One dismissible banner after visit two; remembered; never over the first screen. |
| 3 | **Notification spam and duplicate alerts** | Bundle and CNN Türk both pitch calm alerts, but CNN mixes scheduled bulletins with alerts | Daily cap, one per cluster, quiet hours, no bulletins as pushes, user can see why. |
| 4 | **Dark patterns: streak guilt, reward points, fake urgency** | Inshorts streaks and badges, SmartNews points | Opt-in digest habit only; no loss-aversion copy; no points. |
| 5 | **Clickbait headlines and AI that overcorrects** | The very reason Bundle rewrites headlines; AI rewrite can add errors | Rewrite must be a faithful neutral title with a permanent original toggle; refuse when unsure. |
| 6 | **Hallucinated or ungrounded AI summaries** | Industry cases of notification summaries being wrong (found in web search for Apple notification summaries) | Ground only on supplied title/excerpt; evidence per bullet; "AI özeti" label; thin-evidence refusal. |
| 7 | **Super-app sprawl** (games, astrology, shopping) | Mynet Sana Özel games grid, Sözcü astrology, NTV 1.89 stars after redesign | Utilities limited to Rehber; games P2 and non-intrusive. |
| 8 | **Hidden navigation behind a hamburger** | Bundle frames show games, store and settings behind a drawer | Five visible tabs (section 8); drawer only for secondary links. |
| 9 | **Infinite scroll with no end** | Common in feeds; Inshorts shows a finite card stack idea we can adopt | Finite swipe mode; list mode ends with "Bugünlük bu kadar" and "Daha eski" button. |
| 10 | **Broken or missing images, ragged text and stale or unsourced utility data** | Haberkıbrıs RSS is malformed XML; wrapper apps lag; fragmented pharmacy apps with tiny ratings | Image fallbacks (source logo + color), thumbhash, excerpt sanitization, per-source health flags. Every Rehber card shows source and "son kontrol" time; stale data is greyed with a warning. |
| 11 | **Opaque personalization ("why am I seeing this?")** | Bundle shows a reason label but no control; NTV "Benim Sayfam" did not rescue ratings | Real reason labels, user-visible "ilgi alanlarım" list, one-tap reset. |
| 12 | **Political bias and loaded framing in a polarized market** | Hermes' "other side" framing; KKTC context includes an election (a Gözcü store screenshot dated 14 Kasım 2026 mentions "6 Aralık seçimleri"; unverified) | Attribution-first, no outlet ratings, no editorial labels, a conservative review path for politics; no auto social posting of campaign content. |


---

## 8. Recommended default mobile tab structure

### 8.1 Five tabs

| Tab | TR label | Contains | Rationale |
|---|---|---|---|
| 1 | **Akış** | Top bar: city pill + weather chip. Below: chip row (Tümü, Gündem, Siyaset, Ekonomi, Spor, Yaşam, Teknoloji, Magazin, Dünya), "Öne Çıkanlar" carousel (max 6), audio digest pill ("Günün Özeti"), then the story list (cards show source count + relative time). "Son Dakika" appears as a slim banner only when a breaking item exists | Default home. Mirrors Bundle's feed hierarchy (carousel, audio, list), with Google-News-style tabs placed below. |
| 2 | **Rehber** | District-aware cards: Nöbetçi eczane, Döviz and altın (GBP/EUR/USD/gram), Hava durumu, Namaz vakitleri, Kesintiler (when available), Resmi tatiller, Acil numaralar | Ada's KKTC differentiator gets one-tap access, not a drawer. Brand-new competitors (Haberin Olsun, Gözcü) prove demand. |
| 3 | **Kısa** | "Kısa Haber" swipe mode: one story per card, summary bullets, source count, "Orijinali oku" | The Inshorts-style quick mode (P1). If it ships late, the tab slot is held by **Keşfet** (sources, packages, search) so the bar never changes length. |
| 4 | **Ara** | Search (news, sources, topics, places), recent searches, source and package store, "Haberlere Sor" entry | Search plus the Bundle-style store in one place. |
| 5 | **Ben** | Saved, history, followed sources/topics, mute lists, notification controls and quiet hours, text size, theme, language, data and privacy (delete device), about and legal | Controls live where users look for them; granular control is a pillar. |

### 8.2 Why this and not Bundle's model

- Bundle hides games, store and settings behind a hamburger (frames 2, 7, 9); a **bottom bar makes the best features discoverable** and thumb-reachable (Google News, Ground News, SmartNews, CNN Türk, Mynet all use one).
- Rehber gets tab-level status because **it is the main reason a Turkish Cypriot opens the app daily after news**.
- "Ara" merges search and the store, a pattern Bundle already uses (frame 7), without a separate tab for sources.
- Five tabs is the upper limit for one-handed use at 390 px; the audio player is a **mini-player** above the tab bar, not a tab.
- Tablet and web: the same five destinations become a left rail (as on Bundle web) with the story list and detail side by side.

### 8.3 Story page (second most important screen)

Order from top: close/back, title block with neutral headline + original toggle, "Güncellendi" time, hero image (proxied), **action row (Özet, Dinle, Yazı boyutu, Kaydet, Paylaş)**, AI summary sheet (3 bullets, "n kaynağa göre", evidence drawer), sources list (first reporter marked), headline comparison, update timeline, related stories, and a pinned bottom CTA "Haberin orijinalini oku".

### 8.4 Share sheet

Four targets in one grid: WhatsApp (digest text + link), Instagram Story (card image + sticker-ready link), Facebook (link post with OG), "Kopyala/Diğer". Each attaches a short link with UTM and no personal data.

---

## 9. Open questions for the team

1. Brand check: "Ada" collides with at least two store listings; confirm the name or adopt an alternative via `brand.ts` before store submission.
2. Does Ada show a political-sensitivity review workflow for election season (likely needed immediately given the apparent December vote noted in one store screenshot)? Verify the election date from an official source before using it.
3. Should "Kısa" be a P0 tab or hold **Keşfet** until P1? (Recommendation: ship the tab as Keşfet in v1.)
4. Is audio gated by any paywall? Hermes charges for read-aloud; our brief says out-of-scope payments, so this is a deliberate advantage to advertise.
5. Social cadence audit with logged-in or API access is still needed to size the autopilot (post times, formats, engagement).
6. Google Play data (ratings, installs, reviews) was not collected; Android may have different incumbents.

## 10. Sources (all public, fetched 2026-11-25)

- Bundle App Store record: `https://apps.apple.com/tr/app/bundle-news-breaking-local/id830521905` (via `docs/research/appstore-bundle.json`); screenshots on `is1-ssl.mzstatic.com`.
- Bundle web: `https://www.bundle.app/tr` (headless render).
- iTunes Search/Lookup API: `https://itunes.apple.com/search?...&country=tr&entity=software` and `https://itunes.apple.com/lookup?id=<id>&country=tr` (US storefront used for SmartNews and for the Inshorts/Google News comparison counts).
- App IDs used: Bundle 830521905, Google News 459182288, Inshorts 892146527, SmartNews 579581125, Flipboard 358801284, Ground News 1324203419, BBC 364147881, Guardian 409128287, Hürriyet 307878588, Sabah 501113326, Habertürk 341081552, CNN Türk 414667075, NTV 327359689, Sözcü 405952318, Cumhuriyet 1503350537, TRT Haber 509983402, AA 936244304, Mynet 352826080, Son Dakika 716069012, Ensonhaber 353599677, Halk TV 1528148854, Hermes 6794322902, Gözcü Gazetesi 6752911925, ADA North Cyprus Assistant 6783996527, Ada Kıbrıs 6745177838, Haberin Olsun 6793183078, KKTC Döviz Kurları 6824390163, KKTC e-Devlet 6740135353, Turkcell North Cyprus 903290783, Yenidüzen 448194018, BRT 792660603, Kıbrıs Genç TV 622796026.
- KKTC sites: `https://www.kibrispostasi.com/`, `https://www.yeniduzen.com/` (+ `/rss/`), `https://kibrisgazetesi.com/` (+ `/feed/`), `https://www.gundemkibris.com/`, `https://haberkibris.com/` (+ `/rss.php`), `https://www.kibrisgenctv.com/`.
- Public social page meta: `instagram.com/kibrispostasi`, `instagram.com/kibrisgenctv`, `instagram.com/gundemkibrisgazetesi`, `instagram.com/kibris.gazetesi`, `facebook.com/Kibrispostasi`, `facebook.com/yeniduzen.kibris`, `facebook.com/genctvkibris`.
- Web search (standard mode): KKTC app landscape query returned the App Store page for Detay Kıbrıs Gazetesi (`https://apps.apple.com/us/app/id1376437609`) and KKTC e-Devlet (`https://apps.apple.com/kh/app/kktc-e-devlet/id6740135353`); Bundle criticism query returned no Bundle-specific criticism, only general AI-summary accuracy coverage (e.g. `https://gizmodo.com/apples-notifications-summaries-were-so-bad-its-just-turning-them-off-2000551420`, `https://futurism.com/apple-ai-butchering-news-summaries`).
