# Bundle on a real Android emulator (v6.8.32, 2026-12-02)

Method: Pixel 9 AVD (Android 16, Play Store image), Bundle installed from Google Play by the owner, driven with adb. Screens: `docs/design/bundle-android/`. No account, no Premium.

## What Bundle actually does (verified)
| Area | Observation |
|---|---|
| Onboarding | One screen: region (Türkiye / Deutschland / Global only) + interest chips (News, Technology preselected), "Save & Continue", Sign in link. Notification soft-prompt immediately after, before any value is shown. |
| Home | Top tabs per followed topic (Highlights / All / News / Technology), hamburger drawer, tune icon. Highlights = horizontal card carousel (large photo, source logo + name, bold headline), weather chip, **"Bundle AI Daily Summary"** button, then "For you and more..." list with labels (MOST READ, FOR YOU, FEATURED). |
| Daily Summary | Bottom sheet: headline + 2-3 sentence summary per story with source "Channel:" chip, **audio player (play, scrubber, 4:14 length, 1x speed)**: an AI audio briefing. |
| Drawer | Sign in, live currency/gold ticker (EUR, XAU), topic list with counts, add-topic, bookmarks, settings. |
| Story | Opens the publisher article INSIDE the app (reader webview) with Bundle chrome: progress bar, source name, "Live" badge, share, comments, "Add <source> on Google", prev/next story arrows on the image edges, bottom bar (back, reader/text size, like, share, summary). Ads: banner + native ads. |
| Content Store | Search bar, region switch (INT), Images rail, Select Interests (47 topics incl. NBA, Iran-Israel, Astrology, Dollar). |
| Notifications tab | Inbox of past pushes: source logo, headline, label (FEATURED / BREAKING NEWS), age. |
| Games tab | Bundle Games: "1407 people playing now", success rate, Uniwords, Duo, a daily word game, Premium upsell. |
| Widgets | **5 Android widget providers**: Trending, Updates, Popular, Card, List (found in the package manifest). |
| Android "swipe left" | **No launcher-panel / Discover / Edge integration in the manifest**; stock Pixel launcher left page shows nothing from Bundle. What the owner sees on swipe-left is almost certainly an OEM feed (Samsung / Xiaomi / etc.) or a home-screen widget. Needs the owner's phone model to confirm. |

## What we are missing or weaker (in order)
1. **AI audio daily briefing** (player, speed control): we have read-aloud per story only. Build "Günün Özeti" audio (TTS) on home + widget + notification. P0.
2. **5 widget types** vs our 2 sizes: add Trending / Popular / Card / List variants on Android, Lock Screen on iOS. P1.
3. **Prev/next story navigation inside the reader** (swipe between stories) and a persistent bottom action bar. P0 for retention.
4. **Per-topic top tabs on home + drawer with counts** (fast topic switching). P1.
5. **Markets ticker + weather** in the drawer/feed (we have Services/Rehber; add currency/gold strip on home). P1.
6. **Notification soft-prompt timing**: Bundle asks too early; ours already asks after value (keep).
7. **Games hub with social proof** ("1407 people playing now", success rate). P2.
8. Bundle weaknesses to beat: English-only chrome for TR users on the global region, ad-heavy reader (banner + native + validator overlay), onboarding forces region+topics, no senior mode, no admin-shapeable pushes visible to users.

## Not verified
Premium contents, sign-in flows, widget visuals (not placed), push delivery speed, Turkish region feed (region select tap did not register; feed was Global/English).
