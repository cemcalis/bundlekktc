# Bundle vs Ada: user-eye gap audit (2026-12-01, bundle-audit)

Auditor: read-only on code. Method: used Bundle through every public surface (web in a real browser, store listings, press, sitemaps), then walked OUR running product (API + production web build on ports 5571/5572, seeded temp DB, both stopped and cleaned afterwards) as a first-time user and as a 75-year-old with poor eyesight, plus the committed iOS/Android screenshots in `docs/design/samples`. The Bundle app itself was NOT installed (no Play Store image, Google sign-in needed, third-party APKs forbidden, iOS simulator cannot install App Store apps). Everything about in-app Bundle behavior is therefore second-hand and marked.

Honest headline: Ada already beats Bundle on local relevance, story synthesis, transparency and SEO, and the PARITY table is true for the web. But as a **daily habit product** Ada is far behind: no widgets, no Live Activities, no Android home-screen presence, push never delivered to a device, an admin that can only "pick a story and send", web typography that ignores the user's font-size setting, and a phone-web layout that hides our best feature. The owner is right to say "incredibly lacking" about the surfaces outside the app feed.

## 1. Evidence keys
| Key | Source | How obtained |
|---|---|---|
| B-WEB | `https://www.bundle.app/tr/gundem`, `/tr/search?title=Michael+Caine`, a story page from `sitemaps.bundle.app/sitemaps/tr/posts-20261130.xml` | built-in browser, 2026-12-01. Note: bare `bundle.app/tr` returns nginx HTTP 500; `www.bundle.app` works |
| B-IOS | App Store TR + US listing `id830521905` (v6.9.5, 23 Nov 2026) | WebFetch |
| B-FORBES | Forbes Turkiye, 2 Oct 2025, "Dijital haberciligin kaosuna cozum olarak dogan Bundle" | WebFetch |
| B-MORNING | `https://morning.bundle.app/261201` (daily newsletter page) | WebFetch |
| B-ABOUT | `https://about.bundle.app/tr` (footer says 2021, partly stale) | WebFetch |
| B-TOGG | Webrazzi 2025-02-20 and Webtekno "Togg-Bundle is birligi sesli haber" | WebSearch |
| B-WEBRAZZI24 | Webrazzi 2024-02-13 (pop-up and cookie filter) | WebFetch |
| B-GOBLIN | appgoblin.info/apps/com.dwarfplanet.bundle (third-party tracker, estimates) | WebFetch |
| SAMSUNG | AndroidAuthority / SamMobile / AndroidCentral reports (Oct 2026) on Samsung News shutdown | WebSearch snippets only (AndroidAuthority page itself returned 403) |
| OUR-WEB | our production build, 375 px viewport, DOM measurements via JS, screenshots | this audit |
| OUR-DOC | `docs/PARITY.md`, `docs/STATUS.md` | read |
| OUR-IMG | `docs/design/samples/ios-onboarding-light.png`, `ios-feed-light.png`, `apps/mobile/assets/images/icon.png` | viewed |

## 2. What Bundle actually is today (facts, with source)
- **Scale**: 8M+ downloads (US, DE, TR), 2-3.5M monthly uniques, 15,000+ sources, 140-150k picks/day, 34 employees of which 5 editors run notifications, newsletters and social. Revenue about 90% ads, 5% referral, 5% sponsorship/premium. (B-FORBES). Tracker estimates 5.4M Android installs, 4.58 stars from 72k ratings (B-GOBLIN, estimates).
- **Notifications**: two fixed editorial pushes to everyone, "Morning Bundle" 08:00 and "Daily Bundle" 21:30; all other pushes segmented by interest; segment open rates 8-20% (B-FORBES). Sender stack includes OneSignal and Adapty for subscriptions (B-GOBLIN).
- **Live Match Tracking** (Oct 2026, v6.8.51/6.8.53): scores, goals, cards on Lock Screen and Dynamic Island for 4 Turkish clubs plus the national team = iOS Live Activities (B-IOS).
- **Apple Watch app** (watchOS 10+), macOS and visionOS listed; a reviewer praises the Watch app (B-IOS).
- **Premium**: weekly/monthly/annual subscriptions (TRY 18.99 weekly, 38.99 and 24.90 monthly, 389.90 annual; Premium monthly 26.99, yearly 274.99) (B-IOS). Premium = ad-free (listing wording unclear).
- **Games**: DailyWords, Uniwords, Duo, CrossUp (now multiplayer). Reported first-month retention "up to 70%" and +4.5 min time in app after games (B-FORBES, self-reported).
- **Newsletter "Morning Bundle"** as an emailed page: top 3 with summaries, ad block, "Ne Okundu?" (5 cards), "Bugun neler olacak?" (agenda), BundleGlobal story tagged "BUNDLE AI CEVIRDI", financial outlook, market ticker (USD, EUR, S&P 500, BIST100, gold, BTC) (B-MORNING). No unsubscribe/subscribe form visible in the fetched page (could not verify the email flow).
- **Audio**: Bundle 6.0 advertises listening to audio summaries "while walking or in traffic" and AI translation of foreign news; Togg T10X got a Bundle voice-news assistant via Tru.Store (B-TOGG).
- **Browser hygiene**: since 2024 an opt-in "automatic cookie consent and pop-up ad filter" for source sites opened from the app (B-WEBRAZZI24).
- **Web**: Next.js client-hydrated (we saw skeleton placeholders for 3+ s), cards link OUT to the publisher with UTM, a Google vignette interstitial fired on a story page, a story page for a CNN Turk YouTube video printed the whole YouTube description with hashtags and a CAPS clickbait headline (B-WEB). Search on web has no live suggestions; "Michael Caine" returned 8 near-identical results from 8 outlets with no grouping (B-WEB). Özet pill opens a bottom sheet with 3 bullets plus "Bu Haber Neden Onemli?" after about 3 s (B-WEB, works).
- **Reviews** (the few visible): complaints = ad bombardment (Nov 2024), page jumps while scrolling (2021), feeds stop for days, wanting to block sources/channels, login via Facebook/Google/Twitter seen as a privacy problem (2019); praise = choose sources, Watch app (B-IOS). I could not read Play Store reviews (page truncated) or Sikayetvar (no results): **not verified**.
- **Android swipe-left**: see section 3. I found **no source** saying Bundle owns the leftmost home panel on any phone.

## 3. "Swipe left opens Bundle" on Android: what it is and what Ada can do
**Finding (honest)**: I could not confirm that Bundle is integrated in any launcher panel. Searches for Samsung, Xiaomi, Huawei, Honor, Oppo, Casper, Vestel, General Mobile found nothing; the Honor club page and about page only say "download via AppGallery". Bundle ships on Google Play, App Store and Huawei AppGallery, and sits in Togg's car store (B-ABOUT, B-TOGG). What the owner saw is most likely **Google Discover** (Pixel / stock launchers / Galaxy), **Samsung News/Free**, or an OEM feed (Xiaomi App Vault, Honor/Huawei "Today") showing Bundle-sourced stories, or a Bundle widget. **Not verified; ask the owner for the phone model and screenshot.**

Fact that changes the plan: Samsung News and its widget are scheduled to shut down 2026-12-21 and the leftmost Galaxy panel will most likely fall back to Google Discover only (SAMSUNG; regional scope differs by report). So the leftmost panel on the biggest Android brand in KKTC/TR becomes Google's, not ours.

What is technically possible for a third-party app (from platform knowledge, not re-verified against installed docs):
| Surface | Possible? | What it takes | Verdict for Ada |
|---|---|---|---|
| Take over the leftmost panel | No public API. Only (a) be the default launcher, or (b) an OEM content-partner deal (Samsung News syndication, Xiaomi App Vault, Honor/Huawei) | business contract, not code | Pursue as BD after launch; do not plan engineering on it |
| **Google Discover** | Yes, indirectly: Discover surfaces web pages from Search-indexed sites | strong SSR pages (we have), `max-image-preview:large`, 1200 px+ images, Google News Publisher Center, Search Console, fresh original pages, E-E-A-T pages (Kunye, correction log) | Biggest realistic "swipe-left" win; S-M work, mostly SEO checks |
| **Home-screen AppWidget** (Jetpack Glance / RemoteViews) | Yes | native module via config plugin (the `android/` folder exists, so prebuild is in place) | P0, see G02 |
| Samsung Edge panel | Possible through Samsung's edge-panel/Slook mechanism on Galaxy only; status and tooling in 2026 **not verified** | spike first | P2 spike |
| Quick Settings tile (`TileService`) | Yes; Android 13+ can prompt the user to add it | tiny native module | P1 "Haber" tile opens latest or pharmacy |
| App Shortcuts (long-press icon) | Yes (static/dynamic, 4-5 shown), plus pinned shortcuts | `shortcuts.xml` or expo-quick-actions style plugin | P1 |
| Ongoing / lock-screen notification | Ongoing notifications need a reason (foreground service types are restricted); a persistent "son dakika" bar is policy-risky and users dislike it | opt-in only, user-dismissible | P2, opt-in "Gunun ozeti" pinned notification |
| Android 16 Live Updates (promoted ongoing notification) | For time-bound progress activities (delivery, navigation, live event); eligibility rules apply, **not verified for news** | live score / election night / ferry delay | P2, pair with Live Activities |
| Digital Wellbeing / Glance | No integration for news apps | none | n/a |
| Wear OS tile, Android Auto media app (audio digest) | Yes | native | P2 |
| PWA / web push for non-installers | Yes (we have service worker, VAPID off) | enable VAPID | P1 |

## 4. iOS surfaces: what is possible (all missing in Ada)
Home Screen widgets (WidgetKit, small/medium/large, interactive iOS 17+, configurable via App Intents), Lock Screen widgets (accessory circular/rectangular/inline), StandBy, **Live Activities and Dynamic Island** (ActivityKit; push-to-start from iOS 17.2 so the server can start one for a derby or election night), **Control Center controls** (iOS 18 `ControlWidget`, e.g. "Open Nobetci eczane"), **App Intents / Shortcuts / Siri / Spotlight** (donate stories, "Ada'da son haberler"), Notification Service Extension (rich images, calm rewrite on device), notification categories with actions (Oku, Kaydet, Sustur), Time Sensitive interruption level (needs entitlement; use only for true emergencies), Focus filters, Apple Watch app/complications, CarPlay audio, App Clip for a QR on a poster. Repo check: `apps/mobile/ios` exists (prebuilt Xcode project `Adadev`) so extension targets are feasible; **I did not verify which Expo SDK 58 library (if any) offers widget/Live Activity config plugins**: read the installed docs before choosing.

## 5. Gap table
Legend: P0 = must fix before we can claim "better than Bundle"; P1 = next; P2 = later. Size S (under 1 day), M (1-4 days), L (a week+). Area: web / api / mobile / admin. "Ours" evidence is from OUR-WEB measurements or code greps (no matches = feature absent in `apps/*/src`).

### P0
| ID | Gap | Bundle / good practice | What we do | Evidence | Suggested fix | Size | Area |
|---|---|---|---|---|---|---|---|
| G01 | iOS Home/Lock Screen widgets | Market standard (Apple News, Google News). Bundle listing does not mention widgets (not verified in-app) | None. `WidgetShell` is only an in-app card component; no WidgetKit/App Intents code anywhere | grep WidgetKit/AppIntent in `apps/mobile`: no matches; B-IOS | Widget extension: small = top story, medium = 3 headlines, large = headlines + nobetci eczane; lock-screen rectangular = top headline; StandBy clock+headline. Data from a cached `GET /v1/widget` (tiny, ETag), timeline refresh 15-30 min, deep links to `/story` | L | mobile (+api S) |
| G02 | Android home-screen widget | Google News widget; Samsung News widget (dying, SAMSUNG) leaves a gap | None | no AppWidget/Glance code in `apps/mobile/android` | Glance widgets: Haber (5 headlines, tap opens story), Rehber (nobetci eczane + namaz vakti + TL/EUR), resizable; same `/v1/widget` | L | mobile |
| G03 | Android "swipe-left / news hub" presence | Bundle's presence there unverified; Samsung News ends 2026-12-21; leftmost panel -> Google Discover | Nothing; Discover eligibility never audited | section 3; SAMSUNG | (a) Discover readiness audit: large images with `max-image-preview:large`, fresh pages, Publisher Center, Search Console; (b) widgets G02; (c) QS tile + shortcuts G30; (d) BD talks with OEMs later | M | web / mobile |
| G04 | Live Activities / Live Updates for live events | Bundle shipped Live Match Tracking on Lock Screen + Dynamic Island in Oct 2026 | None. We have no live-score or live-event data model at all | no `liveScore/ActivityKit` matches; B-IOS | Start with what KKTC cares about: election night results, derby/league score, breaking-story "live" updates, ferry/flight delays. Server-driven (push-to-start + updates), Android 16 Live Updates fallback | L | mobile / api / admin |
| G05 | Push never delivered on a real device | Bundle pushes daily and measures 8-20% open rates | Sender is dry-run by default (`ADA_PUSH_ENABLED`), tested only with fakes; web push off (no VAPID); no device-delivery proof anywhere | STATUS "NOT verified: real push delivery"; web `ayarlar` shows blocked/off state | EAS dev build on 1 iPhone + 1 Android, real Expo token, send breaking + digest, log time-to-notification and receipts; enable VAPID for web; add a delivery health card in admin | M | api / mobile / ops |
| G06 | Admin notification control is "pick a story, press send" | 5 Bundle editors run pushes; fixed 08:00/21:30 plus interest segments (B-FORBES) | `Alerts` screen: search story, toggle push, tick Instagram/Facebook/WhatsApp, "Send". No custom title/body, no preview, no schedule, no audience, no test send, no history or open rate | `apps/web/src/features/admin/screens/Alerts.tsx` (205 lines, only `storyId`, `push`, `channels`); `breakingPolicy` hard-coded in `push/service.ts` | **Notification Studio**: compose (title/body/image, calm-rewrite preview per platform), audience (region, district, topic, followers of source, language), schedule/recurring, test-send to my device, send-now vs scheduled, per-send report (eligible/sent/opened), templates, undo window, emergency mode that overrides quiet hours with confirm, auto-rules editor (min sources, categories, hours) | L | admin / api |
| G07 | Web typography ignores the user's font-size setting | Senior-friendly web uses rem so browser/OS "large text" works | Setting root font-size 16 -> 32 px changed NO text (h2 stays 19, body p 13, nav 14): everything is px | OUR-WEB JS probe | Convert type scale to rem, respect `text-size-adjust`, test with Chrome "Very large" and Android font 200% | M | web |
| G08 | Visible text is too small | Min 16 px body, 14 px meta for 60+ readers (WCAG 1.4.4 resize, large-text norms) | Home at 375 px: 389 of ~510 text nodes are 12 px, 11 nodes 11 px, card summaries 13 px, body 15 px. Story body is 17/26 (good) but 28 of 62 text nodes are 12 px | OUR-WEB probe (home + story) | Raise floors: meta 14, body 17, card summary 15; drop 11-12 px entirely; keep tabular numbers | M | web / mobile |
| G09 | Tap targets below 44 px | Apple 44 pt / Android 48 dp; seniors need larger | 68 of 122 interactive elements on home are under 44 px tall or wide: Özet pill 24, "AI basligi duzenledi" 24, topic chips 36, Filtre 36, region 36, info icon 20 x 20, Rehber link 32 | OUR-WEB probe | 48 px min hit area (padding or `::after` expansion) for every control, 12 px gaps; the info "?" icon needs a 44 px target | M | web |
| G10 | No simple/"Buyuk" mode | One switch: bigger text, one column, fewer elements, spoken news. No news app does this well in TR/KKTC | Settings has Theme, Language, District, Headline mode only. Mobile has text size 1-3 (strings `settings.size.*`), web has none outside reader | web `ayarlar` text dump; `strings/settings.ts` | **Sade mod**: 20 px text, single column, 3 big nav buttons (Haberler, Rehber, Dinle), no carousel/chips/filter, big "Bana oku" and "WhatsApp'ta gonder"; offered at first run ("Yazilar kucuk mu?") and in header | M-L | web / mobile |
| G11 | Phone web hides our best feature | Bottom nav with 4-5 labelled tabs (native app has one) | Phone web has a horizontal-scrolling tab row; items cut off at the edge ("Ekonomi", "Mag"); **Rehber comes after all 8 category tabs (it follows "Dunya"), so it is off-screen on first load** and Kisa/Ozet/Magaza/Oyunlar are further right. No bottom nav | OUR-WEB screenshots home + rehber (375 px); `ios-feed-light.png` shows the native bar is fine | Sticky bottom bar on phone web: Haberler, Rehber, Dinle (Ozet), Ara, Ben | M | web |
| G12 | Rehber shows pointers, not answers | The senior's real question is "bugun hangi eczane acik?" | Rehber is a list of cards: "Nobetci eczane: Bugun Lefkosa icin 3 nobetci eczane listeleniyor" (needs another tap for name/phone); "Doviz ve altin: USD 50,79 . 5.886" (second number unlabelled gold) | OUR-WEB `/rehber` text dump + screenshot | Inline the answer: pharmacy name, street, big "Ara" call button, "Yol tarifi"; label every number ("Gram altin 5.886 TL"); district remembered | S-M | web / mobile |
| G13 | Logo is not yet professional | Distinct memorable mark, wordmark lockup, app-icon/notification-icon family, monochrome versions | App icon = sunrise over sea + sun dot + orbit rings (pleasant but reads as weather/travel, no letterform, 5 shapes). Mobile header uses a plain serif "Ada" wordmark; web header uses a tiny icon + same wordmark; name is a working name | `apps/mobile/assets/images/icon.png`; `ios-feed-light.png` | After the name is final: one mark (simple, 16 px legible, works as one-color), wordmark lockup, icon, splash, Android monochrome/notification icon, favicon, OG, widget icon, store feature graphic. Commission or run a proper design round; do not rely on generated art | M | all |
| G14 | Universal/app links are placeholders | `bundle.app/<id>` short links open the app from WhatsApp | `associatedDomains` and Android `autoVerify` marked PLACEHOLDER; AASA/assetlinks only served when env vars set | `apps/mobile/app.config.ts` lines 62, 140; `.well-known/[file]/route.ts` | Configure real IDs, verify on device; without it the WhatsApp-share loop dumps users in a browser | S (ops) + M (test) | web / mobile |
| G15 | Real-device pass never done | n/a | No taps/swipes/haptics on iOS, no 60 fps measurement, no real phone | STATUS "NOT verified" | 1 iPhone + 1 mid-range Android, scripted flows, frame stats | M | mobile |
| G16 | Notifications are not rich or actionable | Image, actions (Read / Save / Mute topic), grouped by topic; "calm" copy | `calmText` copy rewrite exists (good) but no image attachment, no action buttons, no notification categories, no Time-Sensitive flag; Android channels exist (`setNotificationChannelAsync` in `push.ts`) | greps: richContent/categoryIdentifier/interruptionLevel no matches | Notification Service Extension + BigPicture image, categories with Oku/Kaydet/Bu konuyu sustur, thread-id per story, emergency level only for real alerts | M | mobile / api |
| G17 | No push permission moment in onboarding | Ask after first value with a plain-language pre-prompt ("Gunde en fazla 3 haber, gece yok") | Onboarding steps are `lang, region, district, interests`; permission is requested only from the settings toggle (`requestPermissionsAsync` in `push.ts`) | `OnboardingScreen.tsx` STEPS; `push.ts:59` | Add a final "Onemli haberler" step with benefits, quiet-hours default, then the OS prompt; on iOS consider provisional authorization first | S | mobile |
| G18 | Breaking-news latency is unmeasured | Bundle promises "instant"; segments tuned | Ingest polls per-feed with `intervalMin`; no WebSub/push in; no measured source-to-push time; no SLO | `ingest/runner.ts` uses `intervalMin` + jitter; no hub code | Measure p50/p95 publish-to-push on real feeds; shorten interval for 8-10 key KKTC sources; WebSub where hubs exist; admin tile "ortalama gecikme" | M | api / admin |

### P1
| ID | Gap | Bundle / good practice | What we do | Evidence | Suggested fix | Size | Area |
|---|---|---|---|---|---|---|---|
| G19 | Jargon and unlabeled icons | Plain verbs ("Takip ettiklerim") | "Akis", "Sana ozel", "Benim Ada'm", "AI basligi duzenledi", "Baslik yaniltici mi?", "Filtre", "Ozet", "3 kaynak"; native header has two unlabeled icons (store, lightning); FX "5.886" unlabeled; language switch shows only "TR" + a translate glyph | `ios-feed-light.png`; OUR-WEB text dumps | Copy pass with an actual 70-year-old reader: "Son haberler", "Bana ozel", "Takip ettiklerim", "Yapay zeka basligi sadelestirdi (orijinali gor)", label every icon | S | web / mobile |
| G20 | Home first screen is a horizontal carousel | Seniors miss swipe-only content | First viewport: header + strip + tabs + Filtre + a hero carousel (swipe for card 2) + chips; 8 stories = 5,408 px tall, about one story per screen | OUR-WEB probe | In Sade mode and on first visit show a vertical list; keep carousel for power users with visible arrows | S | web |
| G21 | Story page action hierarchy | Share and like in the header; sticky action bar | Share, like, "Okuyucu modunda ac", "Hatali mi? Bildirin", "Siteye git" all after five sections at the bottom; no read-aloud per story | `/haber/...` text dump | Sticky bottom bar: Dinle, Paylas (WhatsApp first), Kaydet, Yazi boyutu | M | web / mobile |
| G22 | No per-story read-aloud | Bundle 6.0 audio summaries; Togg voice news (B-TOGG) | Only Gunun Ozeti player has TTS | `DigestPlayer.tsx`, `digest/player.ts` only | "Bana oku" on every story and Kisa, queue ("sonraki 5 haber"), lock-screen controls | M | web / mobile |
| G23 | Email newsletter | Morning Bundle emailed daily (B-MORNING) | `/ozet` page + push; no email subscription code at all | grep newsletter/e-posta in api+web: none | Double-opt-in "Sabah Ozeti" e-mail with Ne okundu / Bugun neler olacak / eczane / hava / TL; plain text friendly | M | api / web |
| G24 | Web push settings are one toggle | Topic/district control | Web: single "Onemli haberlerden haberdar olun" card, "max 3/day", no topics/district/quiet hours; copy for blocked state is browser-technical | `/ayarlar` dump | Same controls as native, with picture-step help for "izin ver" (Chrome/Safari/iOS A2HS) | M | web |
| G25 | iOS web push needs Add to Home Screen | n/a | No guidance flow; iOS users on the web cannot receive push otherwise | platform fact (iOS 16.4+) | Detect iOS Safari, show a 3-step pictured "Ana ekrana ekle" sheet | S | web |
| G26 | Live scores / sports | Live Match Tracking | None (also no club follow) | greps | Süper Lig (TR) clubs KKTC fans follow + KTFF league; follow club; push goals; Live Activity | L | api / mobile |
| G27 | Auto-breaking rules not tunable | Editors tune segments | `breakingPolicy`: 2+ sources or official + flagged breaking, hard-coded | `push/service.ts:253` | Admin rule editor with dry-run preview ("bu kural dun 7 bildirim uretirdi") | M | admin / api |
| G28 | Emergency channel | n/a | No separate emergency class (deprem, yangin, su/elektrik kesintisi, hava uyarisi) bypassing caps; caps and quiet hours apply to all breaking | `capCount`, `inQuietHours` in `push/service.ts` | Emergency kind, 2-step confirm in admin, source-attributed, rate-limited | M | admin / api |
| G29 | Per-user digest time and extra rituals | Fixed 08:00/21:30 for all | Digests morning/evening exist; user-chosen hour not confirmed | `docs/PARITY.md` rows 16, 18 | Let users pick times; add "Ogle: eczane + hava" ritual | S | mobile / api |
| G30 | Android App Shortcuts and Quick Settings tile | Standard for utility-grade apps | None | greps | Long-press: Son haberler, Nobetci eczane, Gunun ozeti, Ara; QS tile "Haber" | S-M | mobile |
| G31 | iOS App Intents / Siri / Spotlight | "Siri, Ada'da son haberler" | None | greps | App Intents for latest news, pharmacy, prayer time; index stories in Spotlight | M | mobile |
| G32 | Freshness is not visible or guarded | Reviewers complain "stops receiving feeds for days" | Demo cards all say "5 gun"; StaleBanner exists but there is no per-source silence alert in admin that I verified | OUR-WEB home; B-IOS review | Admin alert when a source is silent beyond 3x its median gap; feed header "Son guncelleme 20:48" | S-M | admin / api |
| G33 | Density options | Bundle web: 2-col masonry + Populer rail, dense | One large card per story on phones (~660 px each) | OUR-WEB probe | "Liste / Kart" toggle, remember choice | S | web / mobile |
| G34 | App-store presence | 10+10 screenshots, 4.6 stars from 68k ratings, "What's new" | No signed builds, no listing assets, no rating prompt (`requestReview` absent) | STATUS owner steps; greps | Screenshot set (TR), short video, ASO keywords, review prompt after 3rd digest read | M | mobile |
| G35 | Accessibility not tested with screen readers | n/a | Reduced motion/transparency/contrast verified in Chrome; VoiceOver/TalkBack never run | STATUS accessibility row | Run VoiceOver + TalkBack on the 8 main flows; fix labels, focus order, announcements | M | mobile / web |
| G36 | Web speed on home | Bundle web is slower (skeleton for 3+ s) but ours is not yet 90 | Lighthouse mobile home 0.81-0.86 under default simulated throttling | STATUS "NOT verified" row | Lazy `HomeTabs` panels, single variable font (PERFORMANCE.md) | M | web |
| G37 | Image coverage | Photo-first cards | Every demo card shows vector placeholder art; real image coverage rate from KKTC feeds unknown | `ios-feed-light.png` | Metric "stories with image %", `og:image` fallback fetch, per-source image policy | S-M | api |
| G38 | Source-level controls on mobile | Reviewers ask to block sources | Mute exists (source/topic/author) but mobile has no author mute and no sort in Filter | PARITY open gaps 4 | Finish both | S | mobile |
| G39 | Invite / referral loop | WhatsApp is the viral rail in TR/KKTC | Share per story exists; no "Aileni davet et" with deep link + simple QR | `ShareSheet` | One-tap "Annene/babana kur" invitation (see G58) | S | mobile / web |
| G40 | First-visit web onboarding | n/a | None; district is only in settings, region only in header | OUR-WEB home | One dismissible chip "Ilceniz? Lefkosa/Girne/..." on first visit | S | web |
| G41 | Onboarding length and tone (native) | Shortest path to value | 4 steps; step 1 is a language screen with 3 chips and a mostly empty page; Arabic offered but beyond tr/en locales are machine text | `ios-onboarding-light.png` | Auto-detect language from device; 1 screen "Hangi ilce?" + "Basla"; interests optional later | S | mobile |
| G42 | Pop-up/cookie cleanup when leaving to publisher | Bundle opt-in filter (B-WEBRAZZI24) | "Siteye git" opens the publisher as-is (in-app browser behavior not verified) | story page | Offer in-app browser with consent/popup filter, or lean on Reader mode | M | mobile |
| G43 | Real content/AI at scale unverified | n/a | This audit saw demo data only (8 stories, "Ornek Gazete"); AI blocks extractive without a key | OUR-WEB; STATUS | Run a week of real ingest + AI key in staging and re-audit copy quality ("Ornek Gazete haberine gore:" prefix is dull) | M | api |

### P2
| ID | Gap | Bundle / good practice | What we do | Evidence | Suggested fix | Size | Area |
|---|---|---|---|---|---|---|---|
| G44 | Apple Watch | Bundle has a Watch app | None | B-IOS | Glanceable headlines + Rehber complication | L | mobile |
| G45 | Car (CarPlay / Android Auto / Togg) | Bundle on Togg T10X voice news (B-TOGG) | None | B-TOGG | Audio digest as CarPlay/AA media app; KKTC cars rarely Togg so lower priority | L | mobile |
| G46 | iOS Control Center controls | iOS 18 feature | None | greps | Controls: "Nobetci eczane", "Gunun ozeti" | S | mobile |
| G47 | Samsung Edge panel / OEM feeds | Samsung News ending | None | section 3 | Spike; BD with OEMs | M | mobile |
| G48 | Premium / monetization | Ads 90% of revenue; premium weekly-annual subscriptions | Ads flag off, no premium; sponsors slots exist | B-FORBES, B-IOS | Later; keep ads out of senior mode; "Destekci" tier funding local journalism | L | all |
| G49 | Error and permission copy | n/a | "Tarayici bildirimleri engelledi. Adres cubugundaki site ayarlarindan izin verebilirsiniz." assumes the user knows what the site-settings icon is | `/ayarlar` | Pictured steps, plain words | S | web |
| G50 | Language switcher affordance | n/a | "TR" next to a translate glyph; 6 of 8 locales are machine text | `ayarlar`; STATUS | Label "Dil: Turkce"; hide unfinished locales | S | web |
| G51 | Wear OS tile / Android Auto | n/a | None | - | later | M | mobile |
| G52 | Crash/quality telemetry on devices | Bundle uses Firebase + Kochava (B-GOBLIN) | Privacy-first analytics only; no crash reporting verified | STATUS | Opt-in crash reports (Sentry-like), k-anonymous | S | mobile |

## 6. 75-year-old walk-through (our product, 375 px web + native screenshots)
Task list and result (step counts = taps from opening the site):
| Task | Result | Friction |
|---|---|---|
| "Bugun nobetci eczane hangisi?" | Home -> find Rehber (hidden right in the tab row) -> Rehber -> card says "3 listeleniyor" -> tap -> list. 4-5 steps, name not shown until the end | G11, G12 |
| "Haberi buyuk yazi ile oku" | No text-size control on web outside Reader; browser large-font setting does nothing | G07, G10 |
| "Son dakikada bana haber gelsin" | Ayarlar -> Bildirimler -> permission; message about "site ayarlari" if blocked. On iOS web impossible without Add to Home Screen | G24, G25 |
| "Bir haberi kizima WhatsApp'tan gonder" | Share is at the bottom of a 5-section story page | G21 |
| "Gunun ozetini dinle" | Native: big "Dinle" card on top (good). Web: reachable via Ozet tab, off-screen on phone | G11 |
| Understand the labels | "Akis / Sana ozel / Benim Ada'm / Filtre / AI basligi duzenledi" need explaining | G19 |
Good: story body is 17/26, headings are clear, native feed has the big Sabah ozeti "Dinle" card and a labelled bottom bar, calm copy, no interstitials. Bundle's own story page, by contrast, fired a Google vignette ad and printed a raw YouTube description; so on cleanliness and honesty we already win. The gap is size, hierarchy and findability.

## 7. Ideas that beat Bundle
**Retention loops**
1. **Ritual pushes with user-chosen times**: Sabah (haberler + hava + eczane), Ogle (hizmet), Aksam (ozet). Bundle only has two fixed times for everyone (B-FORBES).
2. **Widgets that answer, not tease**: lock-screen "Nobetci eczane: X, 0392..." and "Namaza 42 dk". Bundle has no KKTC utility layer.
3. **Streak that is gentle**: "bu hafta 5 gun okudun", tied to games (we already have streak code in games screens) but never guilt-tripping; no loss-aversion pushes.
4. **WhatsApp as the growth rail**: invite card, family-group digest link opening the app via verified deep links (G14), reply-to-forward "Haberi dogrula" bot (we already have Ask and corrections).
5. **Follow a place, not just a topic**: mahalle/ilce, belediye, okul; push "Girne'de su kesintisi yarin 09-13".
6. **Yarin neler olacak** (agenda push): Morning Bundle has "Bugun neler olacak?"; we add resmi tatil, secim takvimi, feribot, sinav.

**Notification quality**
7. One push per story event (we have), plus "update to a story you opened" instead of a new push.
8. Per-push controls on the notification itself: Sustur (bu konu), Daha az, Oku. Learn from taps; show "Neden aldim?".
9. Calm copy already exists; add a visible **"Sakin mod"** with 1 push/day and nothing at night as the default for Sade mod.
10. Admin Notification Studio with **"bu kural dun N bildirim uretirdi" preview** and open-rate per segment, which Bundle's 5 editors have in some form but nobody exposes to the publisher.

**Senior mode ("Sade mod")**
11. First-run question: "Yazilar kucuk mu?" -> Sade mod. 20 px, one column, 3 buttons, every icon labelled, voice reads the story ("Bana oku"), WhatsApp send button, no carousels, no ads, no AI jargon (label "Yapay zeka ozeti" only).
12. **Family setup**: a younger relative scans a QR on the parent's phone to set district, text size and notification times in 30 seconds (no accounts needed, matches our anonymous profile).
13. Phone-friendly services: tap-to-call pharmacy and emergency numbers; "Evde misin? Nobetci eczane sana en yakin olan" using district (no GPS needed).

**Offline**
14. Morning "download for the day" on Wi-Fi: top 20 stories + digest audio, so the ferry, village or abroad reader has it. We have offline foundation (PARITY row 22); make it automatic and visible ("Indirildi 07:10").

**KKTC-specific services (Bundle has none)**
15. Eczane per district with call/direction, kesinti haritasi (Kib-Tek), ucus/feribot delay, sinir kapisi/trafik, resmi tatil, namaz, TL/GBP/EUR/altin alarm ("EUR 56'yi gecerse haber ver"), university and municipality notices, secim modu with results Live Activity.
16. Vefat ilanlari and local announcements as a calm, respectful section (heavily read in small communities; **not verified as demand, validate with 10 users**).
17. English edition for expats and students already exists; add a "for newcomers" Rehber (residence, hospital, bus) in en/tr/ru later.

**Trust and transparency**
18. Public **"Neden bu haber?"** and a **correction log** surfaced in-app and in pushes ("Duzeltildi: ..."); Bundle is a black box (bundle-analysis).
19. Source reliability panel per story (first reporter, who copied whom), already modeled by clusters; show "3 kaynak ayni seyi soyluyor" as a trust badge in the feed.
20. Zero-ad, zero-interstitial promise in Sade mode; publish the promise on the site (Bundle shows Google vignette ads, B-WEB).

## 8. What I could not verify
- Bundle inside the app (feed behavior, real notification content/frequency, widget presence on Android, Premium contents, onboarding). Only store listings, press and web were used.
- Whether Bundle is wired into any Android launcher panel; sources found only say AppGallery/Togg. Owner must tell the phone model.
- Google Play reviews and listing (page truncated), Sikayetvar (no results), Bundle help center/blog (no such pages found at `/tr/yardim`, `/tr/blog`; those URLs 404).
- Samsung News shutdown details beyond search-result summaries; Edge-panel and Android 16 Live Updates eligibility for news; Expo SDK 58 widget/Live Activity library availability.
- Our native apps were assessed only from committed screenshots (iOS onboarding, feed; Android feed), not driven. Our web was audited on a seeded demo DB (8 stories, fictional "Ornek" sources), so real-content quality, image coverage and push were not exercised. VoiceOver/TalkBack and a physical device were not run.
- Numbers from B-GOBLIN are third-party estimates; Forbes figures are company-reported.

## 9. Status: mobile gap-closer (gaps-mobile, 2026-12-02)
| ID | Status | Note |
|---|---|---|
| G01, G02, G30 | done by widgets-hub | see docs/WIDGETS.md |
| G10, G17, G41 | done by simple-fast / push-realtime | Kolay mod, 3-step onboarding with notifications step |
| G13 | done by logo agent | docs/BRAND.md |
| G12 | done (mobile) | Rehber opens with the duty pharmacy answer: name, street, duty hours, big "Ara" and "Yol tarifi"; "Diger N eczaneyi gor"; names title-cased; test `gaps-mobile.test.ts` |
| G19 | partial (mobile) | Unlabeled Store and Kisa header icons removed (now labelled rows in Kesfet); copy: Bana ozel, Takip ettiklerim, "Basligi yapay zeka sadelestirdi", "Baslikta sorun mu var?", "Kisa ozet". Web/shared dictionary strings are not mine |
| G21 | done (mobile) | Story action bar: Dinle, Kaydet, Paylas, Okuma, always labelled, floating glass above the home indicator; header keeps only back and more |
| G22 | done (mobile) | per-story "Dinle" in the bar (device TTS, our own summary + key points only); Kolay mod keeps its big in-page button |
| G33 | done (mobile) | Akis: Liste / buyuk kart toggle, remembered (`feedDensity`) |
| G38 | done (mobile) | feed sort En yeni / En cok okunan (API `sort=popular`, remembered) and author/source mute on hub pages |
| G39 | done (mobile) | Ben > Kesfet > "Yakinlarina oner" opens the share sheet with a plain-language message and the site link (WhatsApp is in the sheet) |
| G03 | partial | swipe-left feasibility in docs/WIDGETS.md; Discover readiness is web work |
| G04, G26, G44, G45, G46, G47, G51 | skipped | native Live Activities / Watch / CarPlay / Control Center need new native targets and server data models; not started, would not be honest to half-build |
| G05, G15, G35 | not possible here | need a physical device / VoiceOver run |
| G14 | skipped | `app.config.ts` is not in this role's paths; needs real ids from the owner |
| G16 | owned by push-realtime | mobile notification categories/images |
| G34 | skipped | `expo-store-review` is not installed; adding a native dependency is a release decision |
| G42, G52 | skipped | no consent-filter browser or crash SDK chosen; both need an owner decision (privacy) |
| story -> card reverse transition | skipped | not cheap: needs the scroll position of the origin card; native back swipe already animates |

## 10. Status: web / api / admin gap-closer (gaps-web, 2026-12-02)
Verified: Chrome headless at 390 and 1280, light and dark, hydrated pages; tap-target probe (`scratchpad/gaps-web/taps.cjs`); root text size 150 % without horizontal overflow. Not verified: real iPhone/Android browsers, VoiceOver/TalkBack, 200 % root text size (header row still overflows, see DEVIATIONS).
| ID | Status | Note |
|---|---|---|
| G07 | done | type scale is rem (`scripts/sync-tokens.mjs`), gutter rem, `text-[Npx]` -> rem; test `gaps-web.test.ts` |
| G08 | done | floors 13 / 14 / 16 px (nothing under 13), tested |
| G09 | done | 44 px: chips, small buttons, segmented, footer links, breadcrumbs, region, weather select, logo link; `ada-hit` (44 px pseudo-element) for pills and switches. Remaining sub-44 controls are checkboxes inside 44 px labels |
| G10 | partial | Kolay mod is the simple-fast agent's; this pass added text-size cycle (Yazi), list density and the phone bottom bar |
| G11 | done | phone `TabBar` (Haberler, Rehber, Dinle, Ara, Ben); FX strip and language button leave the phone header |
| G12 | done | Rehber hub answers first: pharmacy name, address, Ara + Yol tarifi, weather, next prayer, USD/EUR/gold, 112 button; remembered district shows a one-tap link |
| G18 | partial | admin "Haber akisi": median / p95 publisher-to-us lag (24 h). Publish-to-push leg and WebSub not done |
| G19 | partial | web copy: Son haberler / Bana ozel / Takip ettiklerim, "Kisa ozet", "Baslik sadelestirildi", every Rehber number labelled. Native strings are the mobile agent's |
| G20 | partial | "Liste" density turns cards into rows and keeps one lead story; the carousel stays the default for "Kartlar" |
| G21 | done | phone story action bar: Dinle, WhatsApp, Kaydet, Yazi boyutu |
| G22 | done (web) | Dinle on every story (bar drives the page's speech button). Queue / lock-screen controls not done |
| G23 | skipped | needs a mail transport + subscriber store + legal text; not started this round |
| G24 | done | web push prefs: son dakika, ozet, ilce, gunde en fazla 1-3, sessiz saatler (`PushHelp.tsx`, device profile prefs). Not exercised against a real push token |
| G25 | done | pictured 3-step "Ana ekrana ekle" on iPhone Safari (shown instead of a dead "unsupported") |
| G32 | partial | admin card: silent sources (3x own median gap, 2-72 h) with a "pipeline" mode when most go quiet together. Feed header "Son guncelleme" not added |
| G33 | done (web) | Kartlar / Liste toggle, cookie, no flash |
| G36 | skipped | HomeTabs panels are already code-split by an earlier agent; no new measurement taken |
| G37 | partial | admin metric: share of stories with a photo (7 d) + worst sources. og:image fallback fetch not done |
| G40 | done | first-visit district question (six chips, skippable), shares the weather chip's storage key |
| G43 | skipped | needs a real-key staging week |
| G49 | done (web) | permission-blocked help in plain words (iPhone vs others) |
| G27, G28 | not mine | push agent (`apps/api/src/modules/push`, `Push*` admin screens) |
| G01-G06, G14-G17, G26, G29-G31, G34-G35, G38-G39, G41-G42, G44-G52 | not web/api in this pass | mobile, ops or later |
