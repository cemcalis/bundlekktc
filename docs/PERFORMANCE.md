# Web performance (Lighthouse mobile)

Owner: web-perf pass, 2026-12-01. Scope: `apps/web` (Next.js 16, Turbopack). Targets (BRIEF 15-17): Lighthouse mobile
performance >= 90 on home, Story, Article, /kisa, /icerik-magazasi, /rehber with BOTH throttling methods, CLS ~0,
per-route client JS under 250 kB gzip, INP good, reduced motion honoured, visuals unchanged.

## Result in one table

Lighthouse 13.6.0, mobile defaults (Moto G Power, 412x823, DPR 1.75, 1.6 Mbps / 150 ms RTT / 4x CPU),
`--only-categories=performance`. Fresh `next build` (Turbopack production), `next start`, seeded API
(`pipeline:once`: 4363 articles, 2826 stories, real source images through the API proxy), image cache warmed.
Scores are medians of 2-3 runs (min-max in the raw logs); machine load from other agents was 3-25 during the runs.

| Route | simulate before | simulate after (HTTP/1.1 lab server) | simulate after (HTTP/2) | applied (devtools) before | applied after (HTTP/1.1) | applied after (HTTP/2) |
|---|---|---|---|---|---|---|
| home `/` | 0.93 (0.79 cold) | 0.81 | 0.86 | 0.93 | 0.98 | 0.96 |
| Story `/haber/...` | 0.88 | 0.84 | 0.91 | 0.91 | 0.98 | 0.94 |
| Article `/gundem/...` | 0.84 | 0.85-0.96 | 0.88 | 0.88 | 0.97 | 0.96 |
| `/kisa` | 0.80 | 0.84 | 0.91 | 0.87 | 0.97 | 0.97 |
| `/icerik-magazasi` | 1.00 | 1.00 | 1.00 | 0.98 | 0.98 | 0.98 |
| `/rehber` | 1.00 | 1.00 | 1.00 | 0.98 | 0.98 | 0.98 |

CLS is 0.000 on every run. TBT dropped from 200-350 ms to 14-60 ms on the HTTP/1.1 applied runs.

**Honest status**
- Applied throttling (real DevTools throttling): >= 0.94 everywhere, >= 0.97 on the HTTP/1.1 lab server. MET.
- Simulated (Lantern, the Lighthouse default): MET on /icerik-magazasi and /rehber (1.00) and, behind HTTP/2
  (how production is served), on Story and /kisa (0.91). NOT MET: home 0.86 (0.81 on the HTTP/1.1 lab server),
  Article 0.88, and everything image-LCP on the HTTP/1.1 lab server (0.81-0.85). Reasons below; they are bytes, not a bug.
- JS budget < 250 kB gzip: MET on Article (243), /icerik-magazasi (242), /rehber (234); missed by 2-7 kB on home (257),
  Story (252), /kisa (256). Cause and the fix outside this role's files are in "Remaining work".
- "Before" is one baseline run per cell (the baseline build was replaced during the work, so there is no HTTP/2 baseline).
  The home baseline varied 0.79-0.93 between runs, so differences under ~0.05 on simulated numbers are noise.
- One applied home run scored 0.69 (hero image took 12 s: cold resize in the local API image proxy). It is excluded from the
  median above and is an API-cache artefact of the lab, not a page regression. The runs are in the scratch dir.

## Methodology (reproducible)

1. Data: `ADA_DB_PATH=.tmp/web-perf/ada.db pnpm --filter @ada/api pipeline:once` (never `data/ada.db`).
2. API: `PORT=5711 ADA_API_URL=<its public URL> ADA_INGEST_ENABLED=false node --import tsx src/server.ts`.
3. Web: `ADA_WEB_DIST_DIR=.next-perf ADA_API_URL=http://127.0.0.1:5711 next build && next start --port 5713`
   (no `--hostname`: next-intl loops on it, see smoke.mjs). The API origin is baked into the rewrites at build time.
4. Warm the image proxy first (fetch every `/v1/img/...` URL found in the six pages): a cold API resize makes the LCP image take
   1-12 s, which no web change can fix. This was the cause of the earlier "0.85 home" confusion together with broken image URLs
   (the API must be started with `ADA_API_URL` equal to the origin the browser can reach, otherwise every image 404s and the run
   measures a page without images).
5. `lighthouse <url> --form-factor=mobile --only-categories=performance --throttling-method=simulate|devtools
   --chrome-flags="--headless=new --no-sandbox --disable-gpu"` (Chrome 158). The first run after a server restart often fails
   with `NO_NAVSTART`; run one throwaway run and repeat.
6. HTTP/2 variant: a 30-line Node `http2` TLS proxy with a self-signed cert in front of `next start` (and a second one in
   front of the API so images are https/h2), Chrome flag `--ignore-certificate-errors`. This is the production protocol
   (docs/DEPLOYMENT.md: Caddy terminates TLS in front of web and api, HTTP/2 and HTTP/3, `encode zstd gzip`); `next start` itself only speaks HTTP/1.1.
7. Chrome trace / Lantern graph: `lighthouse -G=<dir>` saves `trace.json` + `devtoolslog.json`; a small script loads them with
   Lighthouse's own `LanternLargestContentfulPaint` and prints the optimistic/pessimistic node timings (what-ifs by dropping a
   request from the devtools log).
8. INP probe: Puppeteer, 390x844 mobile emulation, CPU 4x, 150 ms / 1.6 Mbps, `PerformanceObserver({type:"event"})`.

## Root cause of the simulated gap (and of `NO_TTI_NETWORK_IDLE_PERIOD`)

**Why simulated LCP is 3-5 s while the observed LCP is ~1 s.** In Lighthouse's Lantern model the LCP estimate is
`max(end time of every non-low-priority-image node in the graph)`. The pessimistic graph marks everything that finished
before the observed LCP as blocking (all scripts, fonts, CSS, the document, low-priority images), the optimistic graph
everything except low-priority images. Because this page finishes loading in ~0.2 s locally but paints the hero at ~1 s, **every
script and font counts**, and under the simulated 1.6 Mbps link the estimate becomes "time to download all non-image bytes +
CPU". Reproduced on the Story page: optimistic 4.0 s, pessimistic 4.9 s, ending with the last script followed by a 112 ms CPU
node; 503-558 kB in the graph. Pages whose LCP is text (`/rehber`, `/gizlilik`, store) use the FCP graph (document + CSS + fonts)
and score 1.00 with the same 240 kB of JS. So the earlier "hydration cost" hypothesis was wrong: hydration is only the CPU tail of
a byte-driven estimate. The levers are bytes before LCP: JS, fonts (5 preloaded faces + one latin-ext face for the lira sign =
90 kB), HTML (47-66 kB gzip because the RSC payload is inlined), the hero image, and low-priority images in the pessimistic graph.

**HTTP/1.1 vs HTTP/2.** All 27 parser-initiated requests (20 scripts, CSS, 5 fonts) go to one origin. Lantern models HTTP/1.1
with 6 connections per origin, so they start in waves (the last scripts started at 3.2 s of simulated time). Over HTTP/2 they
multiplex. The lab server (`next start`) is HTTP/1.1, production is not; HTTP/2 raised simulated scores by +0.05 to +0.07.

**What-if for the zod chunk.** Removing the 44 kB gzip chunk (zod + every contract schema, pulled in by the `@ada/shared` barrel)
from the devtools log lowers Story simulated LCP from 3758 to 3607 ms and home from 5323 to 5097 ms: only +0.02-0.03 on the score.
The JS is not the whole story; the image/font/HTML bytes and the CPU tail are the rest.

**`NO_TTI_NETWORK_IDLE_PERIOD`.** Lighthouse needs a 5 s window with at most 2 in-flight requests and no long task to place
Time to Interactive in `devtools`/observed mode. The baseline home page kept the network busy until 9.5 s: `<Link>` prefetches every
link in the viewport (17 `_rsc` requests: category tabs, search, first cards, each answered twice) and every response ran router
work on the main thread (92-124 ms tasks at 4.8-6.1 s counted as TBT). On a slower or busier machine the window never opens and
the audit fails with that error. Fix: `IntentLink` (prefetch on pointer/touch/focus intent). After it the home page makes 0 `_rsc`
requests, and none of the 78 Lighthouse reports collected in this pass failed with `NO_TTI_NETWORK_IDLE_PERIOD` (the 4 failures were
the harmless first-run `NO_NAVSTART`/interstitial errors). `--preset=perf` gives the same numbers as `--only-categories=performance`
(home simulate 0.80, devtools 0.97 on the HTTP/1.1 server); TTI is no longer a scored metric.

## What changed (all in files owned by this role, performance-only)

| Change | Why | Measured |
|---|---|---|
| `components/ui/Overlay.tsx` + `overlay-ctx.tsx` + `overlay-impl.tsx`: Dialog/Sheet/Popover keep their exact API (same ARIA, focus return, Escape, animation classes) but the Radix implementation (focus trap, scroll lock, popper, ~35 kB gzip, two Radix roots per card x 26 cards) loads on first open, on idle after load, or on trigger hover/focus; `Save-Data`/2g skips the idle load | hydration cost per card, initial JS | JS -24..-26 kB gzip (transfer); applied TBT 354 -> 60 ms (Article), 199 -> 153 ms (home, before IntentLink) |
| `components/shell/LanguageSwitcher|RegionSwitcher` -> static button + lazily loaded Radix menu (`LanguageMenu`, `RegionMenu`, shared `LanguageButton`/`RegionButton`, `region-state.ts`) taking over already open | dropdown-menu in every page's header | included above; first open measured 96-112 ms at 4x CPU |
| `components/ui/IntentLink.tsx` used by StoryCard, LinkTabs, CategoryNav, header search | viewport prefetch storm (see TTI section) | `_rsc` requests 17 -> 0, TBT -30..-60 ms |
| `components/ui/ImageWithFallback.tsx`: `useTranslations` moved into the rare failed/sensitive branches (2 fewer hooks per image), `react-dom` `preconnect()` to the LCP image origin (React emits it as an early `Link: rel=preconnect` header; React already preloads `fetchpriority=high` images) | per-card hydration, connection setup for cross-origin images | TBT, real-world LCP |

Tried and reverted (documented so nobody repeats them): `experimental.optimizePackageImports: ["@ada/shared"]` and
`turbopackRemoveUnusedExports/Imports` (no effect on `export *` barrels), a `turbopack.resolveAlias` browser entry that re-exports a
zod-free slice of `@ada/shared` (saves 8 kB but breaks the build for `features/games|catalog/api.ts`, which validate with zod in the
browser, and re-exporting their schemas brings zod back), a lazy proxy for `createApiClient` (the barrel keeps zod in the graph anyway).

Already in place and verified (no change needed): self-hosted fonts with size-adjusted fallbacks, `fetchpriority=high` + eager hero image,
service worker registered after `load`, `ImageWithFallback` reserves the aspect box (CLS 0), glass hygiene in `styles/glass.css`
(`data-glass=lite` on low-end/Save-Data, solid fallbacks, `will-change` limited), no layout-property animation.

## Bundle composition (initial JS, gzip, home; from `next experimental-analyze` + the built chunks)

react-dom + Next client + router ~169 kB (incl. runtime), zod 35 + shared contract 15 + client 2 = 52 kB (barrel, see below),
@tanstack/query 14.5 kB, lucide icons 11 kB, ICU message formatting 9.4 kB (formatjs), next-intl 6.6 kB, Radix remnants (tabs,
roving-focus, collection, slot, presence) ~9 kB, design tokens 2.3 kB, app code ~35 kB. The 39 kB polyfill chunk is `noModule` and not
downloaded by any browser Lighthouse emulates.

Per route (gzip, scripts referenced by the HTML, excluding `noModule`): home 257, Story 252, Article 243, /kisa 256,
/icerik-magazasi 242, /rehber 234 kB. Before this pass (Lighthouse transfer sizes): 297 / 289 / 281 / 294 / 277 / 269 kB.

## INP, CLS, reduced motion

- INP probe (4x CPU, slow 4G, mobile touch): open summary sheet 32-40 ms, close 32, first button of the Story main 32, Escape 24-32,
  first language menu open (static button -> Radix swap) 96-112 ms. Worst 112 ms: "good" (< 200 ms). Four long tasks on home
  load, none during interactions; scroll produced no interaction events.
- CLS 0.000 in every Lighthouse run and in the probe (home, Story).
- `prefers-reduced-motion: reduce`: `document.getAnimations()` is 0 on home and Story after load and after interactions
  (12 and 5 running animations without the preference). Dialog/menus open and close correctly in both modes.

## Visual regression

Production screenshots, 390 and 1280 px, light and dark, reduced motion, before vs after (canvas pixel diff, threshold 24/765):
Article, Story, store: 0.000-0.005 % of pixels; /kisa 0.018 %; home 0.27-0.32 % and /rehber dark 0.19 % (relative-time labels
"1 sa" -> "2 sa", FX ticker; viewed, nothing else differs). Functional check on the production build: Özet sheet, filter sheet,
report-headline dialog, language menu (8 locales) and region menu open, close with Escape and return focus; the AI-label popover was
verified in the styleguide build (`ADA_STYLEGUIDE=1`): positioned under its trigger, closes, focus returns.

## Remaining work and caveats

1. (Final gate 2026-12-01: adding `"sideEffects": false` to `packages/shared/package.json` was tried and measured; the sum of all client chunks went 603 -> 611 kB gzip, i.e. no gain with Turbopack, so it was reverted. Lazy `HomeTabs` panels remain untried.) **`@ada/shared` has no `"sideEffects": false`** (packages/shared/package.json, not in this role's paths; the change was
   declined by the sandbox). Every client import of `brand`/`REGIONS`/`ApiError` therefore drags zod and all contract schemas into
   every route: 44-52 kB gzip. Adding the flag (and, for the home page, lazy-loading `HomeTabs` panels `MyAdaView`/`ForYouFeed`, which
   statically import `features/catalog/api.ts` and its schemas) should bring home/Story/kisa under 250 kB and is worth about
   +0.02-0.03 simulated score. Both are one-line / small edits in other owners' files.
2. Simulated image-LCP pages stay around 0.86-0.91 behind HTTP/2 because the model charges every font, script and the 47-66 kB
   document before LCP. Further levers, all visual or content trade-offs left to the owners: one variable Manrope file instead of three
   static weights (-19 kB), the lira sign served from the latin face instead of a 9 kB latin-ext face, smaller `sizes` hints for carousel
   slides, a leaner RSC payload (the `Rest` message namespace alone is 15 kB raw).
3. First open of the language/region menu costs one extra swap (96-112 ms at 4x CPU); the chunk is prefetched on idle so no network wait.
4. The lab serves gzip from `next start`; Caddy's `encode zstd gzip` (deploy/Caddyfile) gives similar sizes, so real transfer numbers match the tables (a CDN with Brotli would be ~15 % smaller).
5. Lab noise: simulated runs vary +-0.03 run to run and +-0.05 across restarts; an uncached API image resize can add seconds.


## Home Lighthouse >= 0.90 and mobile feed prefetch (simple-fast, 2026-12-02)

Lab: production build, API with ADA_API_URL on an HTTP/2 TLS proxy (the Caddy protocol), Lighthouse 12 mobile, DEFAULT simulated throttling, images pre-warmed, 4 runs per page.

| Page | Before | After |
|---|---|---|
| Home | 0.84-0.86 (HTTP/1.1), LCP 4.1-4.5 s | **0.90 / 0.91 / 0.91 / 0.91**, LCP 3.5-3.6 s, 576 kB (was 650 kB) |
| Story | 0.93 | 0.93 |
| Kısa | 0.93 | 0.93 |
| Rehber | 1.00 | 1.00 |

Changes that moved the number (each measured separately): (1) hero slide `sizes` = real slide width (86vw / 58vw / 44vw) instead of 100vw: the LCP image drops from the 800w to the 640w file, -50 kB, +0.03; (2) slides 2+ `fetchPriority="low"` so the peeking slide cannot compete with the LCP image, stabilises 0.90-0.91; (3) client i18n messages pruned to the paths client components read (`src/lib/client-messages.ts`, covered by `test/client-messages.test.ts`): document 69.4 -> 64.6 kB gzip, +0.01. HomeTabs panels were already lazy; what-ifs: blocking all JS gives LCP 3.4 s (so JS is about 1 s of simulated LCP), blocking fonts changes nothing.
Honest limits: the margin over 0.90 is thin (lab noise +-0.02); under HTTP/1.1 `next start` the home is 0.87-0.88 (6 parallel connections + a second origin for images). Remaining levers, all outside this role: AVIF for card photos, one inline logo path instead of two 5 kB copies in the RSC payload (header + footer), webp quality 70 for <= 640w.

Mobile feed (already FlashList, thumbhash placeholders, persisted query cache and SQLite snapshots for instant offline-first open): added `usePrefetchAhead` (700 ms after the first cards: first two Story payloads into the query cache, first six images into the expo-image disk cache; `prefetchPlan` is unit-tested). Cold-start time-to-first-cards was NOT measured on a simulator in this pass (the Expo-web export was used for visual review only), so no before/after number is claimed.
