# Parity audit: Ada vs Bundle (2026-11-30 parity-closer; final gate 2026-12-01)

Source of truth: `docs/research/bundle-analysis.md` (feature inventory + parity checklist) and `docs/research/competitor-teardown.md` section 1. Only **functions** are matched; brand, copy, art and game designs are original.

Status: **done** = works end to end and was verified; **partial** = works on one platform, behind a flag/key, or one sub-feature missing; **missing** = not built.
Evidence: `test` = automated test (file named), `smoke` = `pnpm smoke` (86 checks), `shot` = headless Chrome screenshot / DOM dump on a real seeded API (dev servers, temp DB), `xweb` = Expo-web, `export` = `expo export --platform ios` (Hermes bundle builds), `code` = typecheck only.
Not run anywhere: a physical iPhone/iPad, a physical push delivery, tap/swipe/haptic flows on a PHYSICAL phone (the iOS Simulator was driven with taps and swipes on 2026-12-07, see the mobile-qa section below), a real Anthropic key, real Meta/WhatsApp accounts. iOS Simulator (native Debug + Release build, iOS 27.2) and the Android emulator were run and screenshotted in the 2026-12-01 pass.

## Final gate (2026-12-01, current tree)
- `pnpm -r typecheck` green. `pnpm test` **1356 tests green** = shared 149, mobile 85, web 113, api 1009 (+24 in `pnpm test:scripts`).
- `pnpm lint` 0 errors (8 warnings, 3 infos, pre-existing: api ingest, TranslationBox, scripts). `check:colors`, `check:logical-props`, `check:logical-native` (221 files) green. Contrast script: **220 pairs, 0 failing**. `pnpm smoke`: **86/86** (41 s, includes Chrome hydration checks on 25 URLs). `pnpm build` (tsup + `next build`, 423 static pages, no MISSING_MESSAGE). `expo export` web, ios (Hermes, 2533 modules), android all OK. `pnpm release:check` OK.
- Fixed at the gate: mobile Store and Package screens printed their title twice (top bar + large heading); the bar title is now omitted when the page shows the heading.
- Tried and reverted: `"sideEffects": false` in `packages/shared` (no bundle gain with Turbopack, measured sum of all chunks 603 -> 611 kB gzip).
- Full evidence and what is NOT verified: [STATUS.md](STATUS.md).

## Verification numbers (earlier pass, 2026-11-30)
- `pnpm -r typecheck` green (shared, api, web, mobile).
- `pnpm test`: **1325 tests green** = shared 149, mobile 60, web 107, api 1009 (+24 in `pnpm test:scripts`).
- `pnpm check:colors`, `check:logical-props`, `check:logical-native` green. `pnpm smoke`: **86/86**.
- `pnpm lint`: errors remain only in files owned by the visual agents while they work (`StoryCard.tsx`, `Button.tsx`, `Glass.tsx`, `packages/design-tokens`) plus pre-existing ingest warnings; every file touched by this agent is clean.
- Contradictory reports resolved: (1) *API boot with `data/games/answers.json`*: boots fine (`GET /health` 200, `/v1/games/today` 200); the file is committed (not git-ignored), imported statically (bundled by `tsup`), and now guarded by `apps/api/test/games/data-files.test.ts` plus a fatal check in `scripts/ensure-env.mjs` (runs on `pnpm dev`). The destructive "move the file away" experiment was blocked by the sandbox, so the missing-file path is covered by the guard, not by a live run. (2) *One red test*: `feed.test.ts` "/v1/popular" failed only because fixtures are stamped 2026-11-26 while the 72 h popular window read the wall clock; test now pins `Date`.

## Bundle function table
| # | Bundle function | Status | Where it lives | Evidence |
|---|---|---|---|---|
| 1 | Aggregation of many sources | done | `apps/api/src/modules/ingest`, 122 sources / 201 feeds (38 KKTC, 48 TR, 36 world) | test ingest, `docs/progress/sources-scale.md` |
| 2 | Regions TR / Global / DE | done, better | Kıbrıs / Türkiye / Dünya switch (`RegionSwitcher`) + **Global (English) edition** link (`/en?region=world`, header + mobile Ben tab); DE not offered by design | shot header, smoke `/en` |
| 3 | Categories | done | 8 categories from `/v1/config`; header tabs, mobile tab strip | smoke, shot |
| 4 | Feed tabs: For You / All / topic | done | web `HomeTabs` (Akış, Sana özel, Benim Ada'm), mobile feed tabs + topic hubs | smoke, xweb |
| 5 | Filter sheet | done web, done mobile (sort via Akis FeedControls, 2026-12-02) | **new** web `FeedFilter` (category, sort latest/popular, region; replaces editorial home while active, server HTML stays in DOM). Mobile: category tabs + `RegionSheet` (region, district) + FeedControls (newest / most read, list / card) | code + typecheck, web tests; sheet not screenshotted |
| 6 | Öne Çıkanlar carousel, peeking cards | done | **new** web `HighlightsCarousel` (scroll-snap, 86%/58%/44% basis so the next card peeks, arrows md+, dots, reduced-motion aware); mobile swipe carousel | code + smoke home 200; not screenshotted |
| 7 | Popüler list | done | API `popular` section; web right column, mobile list | shot, test feed |
| 8 | Per-card Özet pill | done | web `CardSummary`, mobile `SummarySheet` | test web/parity |
| 9 | Why it matters | partial | web story + article, mobile `WhyBlock`; text only when an LLM provider is configured | code |
| 10 | Clickbait neutral headline, mark, report | done | `Headline` toggle, `HeadlineMark`, `ReportHeadline`, auto-revert after 3 reports | test ai/gates |
| 11 | Article LIKE counter | done | **new** `likes` table + `GET/PUT/DELETE /v1/likes/:subject/:shortId`; voter = salted SHA-256 of device token (else IP+UA), 60 likes/h per voter + route rate limit, `no-store`; web `LikeButton` (story + article), mobile `LikeRow` | test `api/test/engage` (toggle, per-voter, no readable id stored, 429), dom dump shows button |
| 12 | Favorite / save | done | `SaveButton`, bookmarks (device profile) | test profile |
| 13 | Follow AUTHORS | done | **new**: `articles.author_key` (ingest + backfill), `/v1/authors`, `/v1/authors/:key`, follow + mute kind `author` (feed mute filter, For You boost as `author:<key>` pseudo-topic with real byline in the reason), web `/yazar/[key]` (follow + mute), byline link on article, mobile `/author/[key]` (HubScreen) + `AuthorRow`; desk bylines (Admin, Haber Merkezi, agencies) are never offered as authors | test engage (list, page, follow 200/404, mute, feed), shot article byline |
| 14 | AI translation of foreign stories | partial | **new** `GET /v1/articles/:ref/translation?target=tr\|en` (engine now source-language agnostic, number gate, cached); web `TranslationBox` + mobile `TranslationCard` show "AI ile çevrildi" + "Orijinalini gör", only when a translation exists. Needs an LLM key; offline it answers `state=unavailable` and the UI renders nothing | test engage (labels, unavailable), test ai |
| 15 | Günün Özeti with synchronized transcript | done | web `DigestPlayer` now has a full transcript, spoken sentence highlighted (`aria-current`), tap a sentence to jump, auto-scroll (instant under reduced motion); mobile player with text sync + mini bar | code + typecheck; TTS not exercised in headless |
| 16 | "Morning" editorial digest edition | done | digests `morning` / `evening` (`/ozet/{date}/sabah|aksam`, `GET /v1/digest/:date/:edition`) | test ai digest, smoke `/ozet` |
| 17 | Content Store + packages | done | `/icerik-magazasi`, `/icerik-magazasi/paket/[id]`, mobile `store/*`, 17 packages | smoke, test catalog |
| 18 | Breaking push | partial | Expo + Web Push sender, quiet hours, caps; dry-run by default (`ADA_PUSH_ENABLED`) | test push; no device delivery |
| 19 | Calm notification rewrite | done | **new** `calmText()` in `push/templates.ts`: drops shouting openers and emoji, collapses `!!!`, sentence-cases ALL CAPS with Turkish i handling, never alters words or numbers | test `api/test/push/calm.test.ts` |
| 20 | Search over news, headlines, sources, authors, topics | done | `/v1/search` now returns `authors` too (type `authors`), suggestions include authors; web `/arama` Yazarlar tab + section, mobile Ara section | test engage (search authors) |
| 21 | Reader mode | done | `/okuyucu/[slugId]` + **new** `/okuyucu` entry list; mobile `ReaderScreen` | smoke |
| 22 | Offline mode | done | web service worker v2, mobile downloads | test web/parity sw |
| 23 | Region/language switching | done | 8 UI locales (tr, en complete), RTL, Global English edition | test i18n |
| 24 | Header currency ticker, 7 currencies | done | web `FxStrip` now USD, EUR, GBP, CHF, JPY, CNY, RUB + gram gold (`/services/fx?codes=all`, `FxWideSchema`/`TICKER_CODES` in shared); mobile chips | shot (all seven + gold visible), smoke |
| 25 | Weather chip with city selector | done web | **new** `WeatherChip` in the header strip: SSR default (Lefkoşa), `<select>` of the 6 districts, choice remembered in localStorage (optional), live refetch | shot (chip + select) |
| 26 | Theme toggle | done | 3-state switch web, system + amoled mobile | shot light + dark |
| 27 | Hakkımızda, İletişim, Reklam/Yayıncı pages | done | **new** `/hakkimizda`, `/iletisim`, `/reklam` (tr + en, indexable, in sitemap, footer, mobile Ben tab). Contact addresses come from `NEXT_PUBLIC_CONTACT_EMAIL` / `_ADS_EMAIL` / `_PRIVACY_EMAIL`; until set the page says so instead of inventing one | smoke 200 + h1, shot /hakkimizda |
| 28 | Legal (K.K., Gizlilik, Künye, çerez, KVKK, takedown) | done | `/kunye /gizlilik /kullanim-kosullari /cerez-politikasi /kvkk-aydinlatma /icerik-kaldirma-ve-telif /yayinci-basvuru /duzeltmeler /bot`; texts are TASLAK until a lawyer fills `{{...}}` | smoke |
| 29 | QR / app-download promo | done | `Banners.tsx` (desktop QR card, phone bar, dismissible) | shot |
| 30 | Share | done, better | `ShareSheet`, per-channel UTM, OG cards | test social |
| 31 | Games | done (original) | Kelime, Eşle, Haber Bilmecesi; web `/oyunlar/*`, mobile `/games/*`; boot guard for word lists | test games, smoke |
| 32 | Short-card mode | done | web `/kisa` (now with a real server `h1`), mobile Kısa | smoke |
| 33 | Ask the news | partial | `/haberlere-sor`, `POST /v1/ask`; flag off until LLM key | shot |

## Navigation wiring (all pages reachable)
- **Header** (desktop row 1, phone tab row): Kısa, Özet, Mağaza (active also on Benim Ada'm), Oyunlar. Region menu carries the Global (English) edition.
- **Footer**: Rehber, Özet, Kısa, İçerik Mağazası, Oyunlar, Benim Ada'm, **İlgi alanlarım**, **Okuyucu modu**, Haberlere Sor, Kaydedilenler, Takip, Ayarlar; legal column now starts with **Hakkımızda, İletişim, Reklam**. `test/parity/wiring.test.ts` asserts every footer link has a page; smoke crawls every internal footer link (200).
- **Sitemap** `pages.xml` (tr + en hreflang): added Kısa, Özet, İçerik Mağazası, Oyunlar (+3 games), Hakkımızda, İletişim, Reklam, Künye and the legal pages. Deliberately excluded (noindex, personal): Benim Ada'm, İlgi alanları, Okuyucu, author pages, search.
- **Mobile**: new "Keşfet" group in the Ben tab (Oyunlar, Günün Özeti, Haberlere Sor, İçerik Mağazası, İlgi alanlarım, Global edition) and Hakkımızda / İletişim / Reklam in the About group; Kısa has its own tab flag.

## Where Ada is already better than Bundle
| Area | Ada | Bundle (per our research) |
|---|---|---|
| Local relevance | KKTC region, 38 local sources, 6 districts, **Rehber** (nöbetçi eczane, namaz vakitleri, resmî tatiller, acil numaralar, kesinti/uçuş/feribot, TL/GBP/EUR, altın) | Türkiye-centric, nothing for KKTC |
| Story model | One multi-source story page per event: synthesis, key points with evidence, timeline, first reporter, headline comparison | Per-article summaries only |
| AI transparency | "AI" label + explainer on every AI text, original always one tap away, report loop with auto-revert, election-mode guard, refusal on thin evidence; translation shows its own label + original | Black box |
| SEO | True SSR/ISR HTML with JSON-LD, correct `ı->i` slugs, hreflang, daily + news + image sitemaps, IndexNow | Thin shell hydrated on the client |
| Privacy | Anonymous device profile, hashed likes, DNT/GPC honoured, k-anonymity analytics | Not stated |
| Digest | On-device TTS with speed, sleep timer, voice choice, **synchronized clickable transcript**, WhatsApp share | Audio only |
| Notifications | Calm rewrite, quiet hours, caps, one push per event | Standard breaking push |
| Distribution | WhatsApp text, branded cards, short links with channel attribution, admin social center | None for publishers |
| Platforms | PWA with offline + web push, RTL, 8 locales | App-first |
| Calm UX | No interstitials, no ad scripts, dismissible install promo | Sticky install bubble, ad clutter |

## Open gaps (honest list)
1. AI features (why it matters, neutral headline, translation, Ask) need an LLM key and per-source reuse review; without them they are extractive or hidden.
2. Push delivery is dry-run by default; nothing was delivered to a real device.
3. Resolved 2026-12-01: native iOS Debug+Release simulator builds and the Android emulator were run. Still open: taps/swipes/haptics on iOS (no input tool), any physical device.
4. Closed 2026-12-02 (gaps-mobile): feed sort (newest / most read) and list/card layout on Akış, author and source mute on their hub pages. Still open: no weather city chip in the header (weather lives in Rehber and the widgets strip).
5. Author pages exist only for bylines that feeds expose (demo data has fictional bylines); coverage in production depends on the sources.
6. German edition intentionally not offered; six locales beyond tr/en use shared strings only (new `Company`/`Engage` strings exist in tr and en, other locales fall back).
7. Contact e-mail addresses must be set through env before launch.

8. Closed 2026-12-02 (gaps-web, see `docs/research/bundle-user-gaps.md` section 10): rem type scale with 13/14/16 px floors, 44 px targets, phone bottom tab bar, answer-first Rehber hub, story action bar (Dinle, WhatsApp, Kaydet, Yazi), Kartlar/Liste density, web push preferences + iPhone install steps, first-visit district question, admin feed-freshness card (silent sources, photo coverage, ingest lag). Still open on web: email newsletter (G23), publish-to-push latency (G18), "Son guncelleme" feed header, 200 % root text size on the phone header.

## Next improvements
1. Interactive run (taps) on a real iPhone and Android phone, including author, like, translation and filter screens.
2. (done 2026-12-02) Mobile feed sort + layout switch, author/source mute.
3. Screenshot-based visual QA of the carousel and filter sheet once the glass pass lands.
4. Backfill and de-duplicate bylines across sources (same person, two outlets) into one author.
5. Optional per-author RSS and "new from authors you follow" in the daily digest.

## Visual QA evidence (visual-qa, 2026-11-30, final gate)
- Gates: `pnpm -r typecheck` green; `pnpm test` 1330 (shared 149, mobile 61, web 111, api 1009); `pnpm lint` 0 errors (8 warnings, 3 infos, pre-existing); `check:colors` OK; contrast script **220 pairs, 0 failing**; `pnpm smoke` **86/86**.
- Screens: 16 web pages (home, Kisa, story, store, Benim Ada'm, games hub, Kelime, Ozet, search, Rehber, Ayarlar, 404, About, Advertise, Saved, Ask) at 390/768/1280, light and dark (96 headless-Chrome shots, seeded API, image-faker proxy). Earlier rounds covered ar (RTL), en and the pack/publisher pages. No horizontal overflow, no console errors (smoke checks hydration on 25 URLs). Mobile: Expo-web, Android emulator (liquid-mobile), iOS Simulator iPhone 18 Pro via Expo Go (onboarding, feed, story, store, games, Kisa); one bug found and fixed there (Kisa action row hidden under the floating tab bar).
- Fixes by QA: motion removed from the shared bundle (LazyMotion split, Toast CSS animation, Segmented to LiquidPill): home JS 372 -> 321 kB gzip; `CompanyPage` printed a raw i18n key and logged 32 MISSING_MESSAGE at build (key lived only under `Company.contact`); `ChipLink` no longer prefetches in the viewport (10 topic chips per page); 2 biome errors in DigestPlayer.
- Bundle (gzip, per route JS): home 320.6, Kisa 318.6, story 314.2, store 302.5, games 304.8, Kelime 306.3, Benim Ada'm 303.3, Ozet 297.9, search 308.9 kB; CSS 19.4-20.5 kB. All below the earlier ~345 kB baseline.
- Accessibility modes, emulated in Chrome (CDP): `prefers-reduced-motion` -> 0 running animations at rest and after theme toggle + scroll + tab click (151 peak running animations without it); `prefers-reduced-transparency` -> 0 elements with `backdrop-filter`, cards fully opaque (31 glass elements otherwise); `prefers-contrast: more` -> solid cards with strong borders, no wash (screenshots viewed, 390 and 1280, light and dark).
- Performance (local prod build, DevTools-style throttling 4x CPU + 1.6 Mbps probe, own CDP script): home FCP/LCP 1.0 s, TBT ~0 ms, CLS 0; Kisa TBT 62 ms, CLS 0.0013; story CLS 0. glass-web's Lighthouse mobile with applied throttling: home/story/Kisa/store 0.98. **Not proven:** Lighthouse mobile >= 90 under the simulated default on this machine (it returns no TBT/TTI: `NO_TTI_NETWORK_IDLE_PERIOD`, Next route prefetches keep trickling in under throttling; earlier runs with the same flags gave 98 for home).
- Still unverified: a physical iOS device, any real push delivery, a real Anthropic key (AI blocks stay extractive/hidden), iOS native build (no CocoaPods; Expo Go only), Android blur on in-content cards (solid wash by design), Docker image build.

## Final gate 6 (2026-12-05): Bundle live findings vs Ada
Source: `docs/research/bundle-live-android-findings.md` (Bundle 6.8.32 on a real emulator). Status is code + tests + web screenshots; native screens were NOT driven on a simulator this round (see `docs/STATUS.md`).

| Bundle does | Ada | Status | Evidence |
|---|---|---|---|
| AI Daily Summary sheet + audio player | **Günün Özeti**: 5-8 ranked stories, 2-sentence summary, source chip, per-story progress, speed 0.75-2x, device voice (no server audio), transcript highlight; web `/gunun-ozeti` and `/ozet`, mobile player | done (web screenshot reviewed; mobile code only) | `docs/BRIEFING.md`, `apps/api/test/briefing`, smoke |
| Prev/next story inside the reader + persistent bottom bar | web `StoryNav` (arrows, keyboard, swipe) + bar Geri / Yazı boyutu / Kaydet / Paylaş; mobile `StoryPager` | done (web); mobile not seen on a simulator | `docs/progress/reader-home.md` |
| Per-topic top tabs + drawer with counts | Öne çıkanlar / Tümü / Bana özel / Takip ettiklerim + topic chips; `TopicDrawer` with counts | done | home screenshot 390/1024/1280 |
| Currency/gold ticker | header strip: weather + 7 currencies + gram gold; "veri yok" calm state, no invented numbers | done | home screenshot |
| 5 Android widgets + iOS lock screen | 6 Android providers (incl. markets, briefing) + iOS small/medium/large/lock/markets/briefing; `GET /v1/widget/top` | built + compiled; placed on emulator earlier (Android); iOS only rendered in a harness | `docs/WIDGETS.md` |
| Notifications inbox + labels | inbox kept; **Push Studio** (`/admin/push`): rules, segments, compose with phone preview, test devices, caps, quiet hours, kill switch | done in code; real delivery NOT verified | `docs/PUSH.md` |
| Games with social proof ("1407 people playing") | games kept; **no social-proof numbers by design** (BRIEF: never fabricate) | skipped on purpose | `docs/progress/games.md` |
| Senior mode (Bundle has none) | **Kolay mod**, one switch, larger text and targets | done (beyond Bundle) | `docs/ACCESSIBILITY.md` |
| Region/interest onboarding, ad-heavy reader | 3-step onboarding with notification step after value; no ads in reader | done | `docs/DESIGN.md` |
| Swipe-left Android panel | no OEM/Discover integration (Bundle has none either); widgets cover it | skipped | `docs/WIDGETS.md` |

Gate-6 fix: header overflowed between 1024 and 1279 px (search field pushed the theme switch off screen); search is now an icon below 1280 px.

## iOS Simulator pass (2026-12-07, mobile-qa; `docs/progress/mobile-qa.md`)
Driven with real taps/swipes on iPhone 18 Pro (iOS 27.2) and an iPhone SE-class sim, screenshots in `.tmp/mobile-qa/shots/`. Proven on the simulator (not on a physical phone): onboarding with the system notification prompt; home feed (photo and text cards, topic tabs, breaking banner, markets strip, resume shelf); story reader with pager swipe, save, share sheet with card preview, speak; Günün Özeti player (play, pause, next, speed, progress, chapters); Turkish search incl. empty state; saved, history, following, push inbox; settings (text size, quiet hours, daily cap, sound); Kolay mod (home, story, briefing); dark mode; system Dynamic Type XXXL; Kısa; offline error state; push banner, tap to story, Kaydet action; home screen widgets small/medium/large (light + dark, real data, row tap opens the story). Android debug build run on emulator `ada_pixel` (home, story, briefing, Ben, Kısa). Proves on a simulator: feed tabs (row 4), reader swipe between stories, briefing player on mobile, notification actions, iOS widgets placed. Still not proven: VoiceOver/TalkBack, Lock Screen widgets, real push delivery, haptics, 60 fps.

## Release gate (2026-12-08, release-gate; `docs/progress/release-gate.md`)
No new Bundle gap was closed or opened this round; evidence changed:
- Reader / story page: layout shift (StoryNav) now fixed, CLS 0 on home and story (web-polish, Lighthouse JSON checked by the gate).
- Widgets (live finding "5 widget types + lock screen"): iOS small, medium and large placed on the simulator Home Screen with live data, light and dark (screenshot `.tmp/mobile-qa/shots/sheet-W.png`); Lock Screen, Markets, Briefing widgets and StandBy still not placed.
- Never the same story twice (owner constraint, beyond Bundle parity): 0 repeated ids/paths/headlines on 124 API surfaces; about 0.6% of shown stories remain the same event twice (about 9 pairs in ~1,400); numbers in `docs/STATUS.md` round 9.
- AI summaries (Bundle's strongest point): on the 20-output re-grade the free local model is still clearly below Claude (fluency 2.9, usefulness 2.5 of 5); this is the largest remaining gap versus the "best in the world" goal and cannot be closed without a larger model (GPU box) or a key.
- Still needs a real device: push delivery (G05), real-device pass (G15), VoiceOver/TalkBack (G35).
