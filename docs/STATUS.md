# Ada status (release gate, round 9, 2026-12-08)

One page: what is proven, what is not, what the owner must do. "Ada" is the working name (`pnpm rename-brand`). Numbers come from runs on the current tree; logs in `.tmp/final-gate-6/`.

## Round 9: release gate (2026-12-08)

Gatekeeper pass after four agents (story-dedupe, ai-quality, mobile-qa, web-polish). Log: `docs/progress/release-gate.md`; owner steps: `docs/RELEASE-CHECKLIST.md`.

**Verified today (ran here).**
- Gates: `pnpm -r typecheck`, `pnpm test` (shared 154, mobile 152, web 179, api 1,384), `pnpm lint` (0 errors; was red: one format error in `apps/mobile/metro.config.js`, fixed), `check:colors`, `pnpm smoke` 86/86, `pnpm test:scripts` 30, `pnpm release:check` (was red: ios config JSON parse, fixed).
- Integration on the real corpus (copy of `enrich150.db`, 9,575 articles, embeddings from the quality-verify replay): replay with the story pass and judge on a cap of 40 -> stories 6,444 -> 6,017 (427 merges, judge merged 18 of 40 judged); labelled article pairs precision 0.990, recall(s) 0.834 (the story agent's numbers reproduced, both ran the same code). Then API + web on random ports 5901/5902, a copy of that DB shifted so that "today" has content.
- **Duplicates on all surfaces:** 124 surfaces (home shelves, latest 5 pages, 3 regions, breaking x130, popular, 10 categories, 30 topics, 6 districts, 12 searches, widget x2, briefing, RSS + JSON feed x7 scopes, sitemaps, related for 30 stories), 3,820 items, 1,402 unique stories. Repeated story id / path / normalised headline on any surface: **0**. Independent suspect detector (same headline or copied excerpt): 15 story pairs sit together on a surface, **12 are recurring daily formats of different days** (nöbetçi eczane, "borsa güne nasıl başladı", gram altın), 3 are real or arguable (Hicaz railway, NATO summit, rain). Nearest pairs (bge-m3 cosine >= 0.80 within 24 h, 46 pairs, read by me): about **9 are the same event shown twice** (match reports, a seized-alcohol operation, the yellow-code weather alert, the snow school-holiday wave, a gold price page), the rest are recurring formats or developments. Visible duplicate rate about 0.6% of shown stories. Push candidates (breaking list, 130 stories): 1 suspect pair; the push guard itself (`push-guard.ts`) has tests, but no real push campaign existed in this DB, so its effect on a live stream is not measured.
- **Indexable stories and boot sweep:** with the replay DB (all `indexable = 0`), the boot sweep (`fullSweepIndexability`) set 780 of 6,014 visible stories (13%) indexable on first boot (all multi-source; 4,097 single-source stories wait for AI enrichment), 2 more on the next boot. `node scripts/seo-lint.mjs --sample 40`: **0 errors**, 2 warnings (`/duzeltmeler` short description, no JSON-LD); `--sample 100`: 0 errors, 5 warnings; `--sample 300`: 0 errors, 10 warnings. Two runs showed errors that were not SEO defects: API stalls (see below) produced HTTP 500 pages, and a story merged online stayed in a cached per-day sitemap for up to 24 h (page 308-redirects, the lint flags it as canonical-not-self).
- **Product bug found and fixed:** `refreshRanks` (every 2 minutes) took 7.0 s per run on 5,682 stories because SQLite chose a quadratic join order (no `ANALYZE`); the API stalled for seconds. Now 65 ms with identical output (DEVIATIONS). With the fix, API latency over a 4-minute watch stayed under 0.6 s while all background jobs ran.
- **AI quality, my own grading of 20 new outputs** (`ai:bench`, qwen3:8b, seed `rg-20261208`, new prompt + claim pass + coherence gate, DB copy only, machine under load): 16 published AI outputs, 4 gate-rejected (fall back to extractive). Rubric means on the 16 published: faithfulness **3.4**, fluency **2.9**, neutrality **4.8**, usefulness **2.5** (all 20: 3.3 / 2.9 / 4.6 / 2.5). 7 of 16 have a faithfulness defect (<= 3), 3 of 16 are real fabrications or distortions (<= 2: invented "career benefit" key point, "three per cent" -> "üçte bir" in the headline, an inflated "yüz binlerce" fish count). Gate stats: clean first attempt 25%, repaired 5%, partial (parts dropped) 45%, regenerated 5%, extractive fallback 20%; "why it matters" kept for 35% of stories; 75 s per story on a loaded machine (48 stories/hour; the earlier unloaded measurement was 70-93/hour). **The ai-quality agent produced no live numbers (Ollama was down for it), so none of its claimed improvements were confirmed by me; on this sample quality is not better than the 4.07 / 3.47 / 4.73 / 2.87 of round 8 (30 outputs, different grader and sample, so not strictly comparable).**
- Spot checks of the four agents' claims: Lighthouse JSONs (home and story: performance 1.0, a11y 1.0, SEO 1.0, LCP 1.8 s, CLS 0), widget screenshot sheet seen (small + medium widgets, light and dark, live data), tests and files exist (claims.ts 471 lines, claimpass.ts, coherence.ts, regression set of 51 cases, story-pass, feed collapse tests).

**Not verified.** Real device (touch, haptics, 60 fps, VoiceOver/TalkBack); Lock Screen, Markets, Briefing widgets and StandBy; real push delivery and its latency; Docker image and Caddy TLS; real Meta/WhatsApp accounts; signed builds and store review; legal texts (drafts); live behaviour of the story pass with the judge on over time (judge calibration is 50 cached answers of 88 labelled band pairs); entailment catch rate and gemma3:12b vs qwen3:8b on the new prompt.

**Worse than Claude / than the target (honest).** AI text: fluency about 1.3 points lower, usefulness vague, a third to a half of outputs carry a distortion that gates do not catch (number words, dropped hedges, invented effects); the numeric gate compares digits only. About 0.6% of shown stories are still the same event twice. Throughput on one Mac is at the limit of a peak news day. No admin web screen for possible duplicates (API only).

**Known issues (also in the checklist).** Merged story URLs linger in a past-day sitemap for up to 24 h; legacy `/digest` next to Günün Özeti; `/duzeltmeler` and `/en/iletisim` SEO warnings; Künye meta description until the owner fills the template; push deep link `/ozet` still maps to the legacy digest; the app-to-widget config hand-off is unproven; Android was driven only as far as home, story and briefing.


## Verified (with evidence)
| Area | Result | Evidence |
|---|---|---|
| Types | green in shared, api, web, mobile | `pnpm -r typecheck` |
| Tests | **1,869** pass (2026-12-08): shared 154, mobile 152, web 179, api 1,384; plus scripts 30 | `pnpm test`, `pnpm test:scripts` (offline) |
| Lint / rules | 0 errors (14 warnings, 2 infos); no hard-coded colors; logical CSS props (web + 276 native files) | `pnpm lint`, `check:colors`, `check:logical-props`, `check:logical-native` |
| Contrast (AA) | **220 pairs, 0 failing** | `packages/design-tokens/scripts/contrast.mjs` |
| End to end | **86/86** checks in 15 s: API + built web on random ports, temp DB, crawler files, JSON-LD, Chrome hydration | `pnpm smoke` |
| Builds | api + web (`pnpm build`); `expo export` web / ios / android all exit 0 | `pnpm build`, `.tmp/final-gate-6/export-*.log` |
| Native builds | fresh `expo prebuild --clean` (development variant) then iOS Simulator **Debug** (`Adadev`, arm64, widget extension included) BUILD SUCCEEDED; Android `assembleDebug` BUILD SUCCESSFUL. iOS Simulator **Release** (same scheme, arm64) BUILD SUCCEEDED | `.tmp/final-gate-6/xcode.log`, `xcode-rel.log`, `gradle.log` |
| Web visuals (this gate) | home 390 / 1024 / 1280 light + dark, Günün Özeti, story reader (arrows, bottom bar), topic tabs, markets strip, logo contact sheet, Kolay mod screenshot reviewed. Fixed: header overflowed from 1024 to 1279 px (theme switch pushed off screen); search is now an icon below 1280 px | `docs/design/samples/`, `docs/progress/final-gate-6.md` |
| Web performance | Lighthouse 13.7 mobile, DEFAULT simulated throttling, production build of home: first (cold) run **0.90** (LCP 3.5 s, TBT 40 ms, CLS 0), next four runs 0.99-1.00 (LCP 0.9 s). The demo database has no photo files (image URLs 404 and the category-art fallback renders), so a real-photo LCP is not represented; the earlier measurement with photos was 0.90-0.91 (`docs/PERFORMANCE.md`) | `scratchpad/final-gate-6/lh/` |
| Android widgets, 9 | placed on an emulator earlier (light + dark) | `docs/WIDGETS.md` |
| Accessibility modes | reduced motion, reduced transparency, `prefers-contrast: more` verified in Chrome earlier; Kolay mod 56 px targets and AAA ink tested | `docs/ACCESSIBILITY.md`, `docs/progress/visual-qa.md` |

## NOT verified
- **Mobile on a real device**: round 9 drove the iOS Simulator (and a little of an Android emulator) with taps/swipes and placed the small/medium/large iOS widgets on the Home Screen (see Round 9 below); Lock Screen, Markets and Briefing widgets, StandBy, haptics, VoiceOver/TalkBack and fps were not.
- ~~Story page layout shift~~ fixed and re-measured in round 9 (CLS 0, web-polish).
- **Real iPhone/iPad and any real Android phone**: no touch, haptics, 60 fps measurement.
- **Real push delivery** (Expo/APNs/FCM, web push): Push Studio, rules, caps and kill switch are tested with fakes and run in dry-run by default (`ADA_PUSH_ENABLED`).
- **Real Anthropic key**: AI summaries and Günün Özeti summaries fall back to the source excerpt without a key; AI paths only tested with fakes.
- **Real Meta / WhatsApp accounts**: social posting only in dry-run.
- **Store review and signed builds**: no Apple/Google/EAS accounts; no signed `.ipa` or store AAB.
- **Docker image, Caddy TLS**: Docker not installed.
- VoiceOver and TalkBack were never run (only automated and Chrome-emulated checks).
- Legal texts are drafts; de/ru/ar/fa/el/fr are machine translations (tr, en complete).

## Bundle gap status
Source: `docs/research/bundle-user-gaps.md` (52 gaps, G01-G52) and `docs/research/bundle-live-android-findings.md` (8 "missing or weaker" items). Counted from the status tables in those docs plus the progress docs of the push, widgets, briefing and reader agents.

| Status | Gaps (of 52) | IDs |
|---|---|---|
| Done | **25** | G01 G02 G06 G07 G08 G09 G10 G11 G12 G13 G16 G17 G21 G22 G24 G25 G27 G30 G33 G36 G38 G39 G40 G41 G49 |
| Partial | **7** | G03 (swipe-left: feasibility only), G18 (feed lag metric, no WebSub), G19 (copy; native strings), G20 (list density only), G28 (breaking keywords like deprem exist; no separate emergency channel bypassing caps), G32 (silent-source card; no "Son güncelleme" header), G37 (photo-share metric; no og:image fallback fetch) |
| Needs a real device | **3** | G05 (push delivery), G15 (real-device pass), G35 (VoiceOver/TalkBack) |
| Skipped / not started | **17** | G04 G26 G44 G45 G46 G47 G51 (Live Activities, Watch, CarPlay, Control Center: new native targets), G14 (needs real ids), G34 (review prompt needs a native dependency decision), G42 G52 (privacy decision), G23 (newsletter), G43 (needs a real-key week), G29 G31 G48 G50 (no work recorded) |

G36 (home Lighthouse) is counted done on the 0.90 cold run; the margin is thin (lab noise about 0.02) and untested with real photos.

Live-findings items (8): AI audio briefing = done (Günün Özeti); 5 widget types + lock screen = done in code, Android seen on emulator; reader prev/next + persistent bar = done (web seen, mobile code only); topic tabs + drawer counts = done; markets strip = done; notification soft-prompt after value = kept; games social proof = skipped on purpose (never show invented numbers); weaknesses to beat (English chrome, ad-heavy reader, forced onboarding, no senior mode) = done. Count: 7 done, 1 skipped on purpose.

## Owner next steps (in order)
Full Turkish checklist with steps, time and cost per item: `docs/RELEASE-CHECKLIST.md` (this list is the short version).
1. **Name + domain**: `pnpm rename-brand "Name" --domain yourdomain.com --bundle-id com.company.name --dry-run`, rerun without `--dry-run`, then `pnpm lint && pnpm typecheck && pnpm test`. Bundle ids cannot change after the first store upload. Skim `docs/design/logo/contact-sheet.png` afterwards.
2. **Legal**: `cp deploy/legal-values.example.json deploy/legal-values.json`, fill it, `node deploy/fill-legal.mjs deploy/legal-values.json`, then `--check`; have a lawyer review. Set `ADA_CONTACT_EMAIL`, `ADA_ADS_EMAIL`, `ADA_PRIVACY_EMAIL`, `ADA_PUBLISHER_EMAIL`.
3. **Server**: VPS (Ubuntu 24.04, 2 vCPU / 4 GB) with Docker; DNS A records for `@`, `www`, `api`; `deploy/.env.production` from the example (`openssl rand -hex 32` for secrets); `docker compose -f deploy/docker-compose.yml --env-file deploy/.env.production up -d --build` (first image build is untested); then `node deploy/smoke.mjs --api-url https://api.yourdomain.com --web-url https://yourdomain.com`; submit `/sitemaps/index.xml` to Google Search Console and Bing. Re-measure Lighthouse with real photos.
4. **Keys** (each optional): `ANTHROPIC_API_KEY` (+ per-source AI permission in `/admin` > Sources, cap `ADA_AI_DAILY_BUDGET_USD`); `VAPID_*` + `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `ADA_PUSH_ENABLED=true` for push (test devices first in Push Studio); `EXPO_ACCESS_TOKEN`; Meta `META_*`, WhatsApp `WHATSAPP_*` (verify before `ADA_DRY_RUN_SOCIAL=false`).
5. **Apps**: Apple Developer, Google Play, Expo account; `cd apps/mobile && eas build --profile production --platform all`, then `eas submit`; fill `ascAppId`, `appleTeamId`, Android signing fingerprint (`docs/RELEASE.md`); real store screenshots.
6. **Real-device pass**: preview build on a real iPhone and Android phone; walk the briefing player, story pager, topic tabs, widgets (place on Home and Lock Screen), Kolay mod; send a real test push; run VoiceOver and TalkBack on the main flows.
7. **Content rights**: review each source's terms (`tosReviewed=false` for many) and get written permission where flagged (`docs/CONTENT-POLICY.md`, `docs/REQUESTS.md`).
8. **Re-run the gate** after any change: `pnpm -r typecheck && pnpm test && pnpm lint && pnpm check:colors && pnpm smoke`. Native: `expo prebuild --clean`, `LANG=en_US.UTF-8 pod install` (CocoaPods fails without it), `xcodebuild` / `gradlew :app:assembleDebug` (JDK 17, `source scripts/env.sh`).

## Sources and duplicates
Verified 2026-12-05 by `sources-dedupe-verify` on the current tree (details: `docs/progress/sources-dedupe-verify.md`, `docs/SOURCES.md`, `docs/DEDUPE.md`).

**Run.** `pipeline:once` into a fresh temp DB (live fetches, 1 req/s per host, robots + ETag respected): 189 feeds, 189 ok, 0 errors, 4,559 new articles, 3,549 stories, 434 with 2+ sources (max 19 sources in one story). The catalog has 124 sources, 109 enabled; all 109 produced articles in this run (KKTC 31 sources / 735 articles, TR 45 / 2,592, world 33 / 1,232). Seven KKTC outlets (Havadis, Volkan, Diyalog, Politika, Afrika, Kıbrıs Telgraf, Yenigün) have no verifiable feed and were NOT added (no invented feeds).

**Duplicates, numbers.**

| Measure | Before (old engine) | After |
|---|---|---|
| Merge precision on 456 hand-labelled pairs (replay of 9,575 real articles) | 0.692 (53 false merges) | 0.994 (1 false merge) |
| Recall on must-merge pairs | 0.418 | 0.692 |
| Biggest chained story | 69 articles | 33-39 |
| Independent suspect-duplicate story pairs (agent's replay) | 32 of 5,178 stories | 37 of 6,919 (about 7 real, rest are recurring formats) |
| Same detector on today's fresh DB | not measurable (old engine removed) | 13 of 3,548 stories (0.37%), about 5 real |

The duplicate rate did not fall in the suspect-pair measure; what improved is false merging (different events chained together) and story size. Real misses remain (about 7 per ~9.5k articles): e.g. same outlet re-posting a headline with one word changed, agency wire copy from the same group (A Haber / A Spor), an identical headline 32 h apart. The model never merges below p 0.70, so those stay visible as separate stories.

**Surfaces (evidence: audit script run against the API on a random port, results in the scratchpad `audit2.out`).** 126 surfaces, 4,505 items checked, 74 paginated surfaces (5 pages x 20 where data allowed, 29 reached 5 full pages): home (5 variants, all shelves together), latest, region x3, popular sort, breaking, for-you, popular, 8 categories, 30 topics, 6 districts, 10 sources, archive x2, search x10 queries, related for 30 stories, briefing x3, widgets x6 kinds, RSS/Atom/JSON x 12 scopes, sitemap index + all per-day files + news. Result: zero repeated story ids, zero repeated canonical paths (story path and lead-article path), zero repeated normalised headlines on every surface. The "kısa" tab is disabled in `/v1/config` (`enabled: false`), so it was not testable; its content comes from the same story lists.

**Critical read of 20 multi-source stories** (8 largest + 12 random small): 17 correct merges, 3 questionable. Questionable: (1) the F-16 story (22 articles) holds one Milliyet piece about a different event ("ABD, İran İDA'sını vurdu"); (2) the Hürmüz tanker story merges a single-tanker explosion (12-03/04) with the later "5 tankers" report (the count rule does not understand the word "bir" vs a digit); (3) one Sabri Ülker foundation story merges a project launch with a separate conference piece. Of the 20 highest-similarity non-merged pairs (excluding date-stamped daily recurrences), 13 are legitimate separate stories (pharmacy lists per day, ntv daily earthquake page, Peugeot models, promo codes, price tickers) and about 7 are real misses (listed above plus Sarıgül "9 gözaltı daha", MINI price list, İstanbul snow holiday).

**Gates (all on the final tree):** `pnpm -r typecheck` green; `pnpm test` green (shared 154, mobile 151, web 177, api 1,143); `pnpm lint` 0 errors (15 pre-existing CSS warnings); `pnpm check:colors` OK; `pnpm smoke` 86/86 (demo seed, not real data).

**Fixes made during verification (all logged in DEVIATIONS.md):** catalog package `ekonomi-tl-sterlin` and its tests referenced the disabled `financial-mirror`; shared source-config test used a stale ToS date; **the `topics` table was only filled by `seed:demo`, so a real database had no topics (topic pages 404, no rule topics)** - fixed with an idempotent topic seed at API boot and in `pipeline:once`; the web browser alias slice lacked `uniqueById`, which broke `next build` (and so smoke).

**Not verified / limits.**
- Topics for the audit DB were back-filled with a one-off script after the pipeline run (the topic fix came after it), not by a second live pipeline run.
- Indexing (quality-verify, 2026-12-06): with the free local AI default-on and current source configs, 716 of 5,178 stories (13.8%) of the real corpus copy are indexable after only 150 clusters were AI-enriched (was 6 of 3,549): 114 of the 117 AI stories plus 602 multi-source stories with >= 2 excerpt-allowed sources; 4,097 single-source stories have only 14 indexable until the backlog is enriched. Thin or ungated stories stay `noindex,follow` (policy `thin_content`).
- The AI path is now exercised with the free local model (see Free local AI below); neutral titles, summaries and topics exist for the 115 enriched stories only.
- The dedupe recall of 0.692 and the 3 false-merge patterns above are measured/read on today's news only; behaviour on other weeks is untested. No human labelling of the full 3,549 stories.
- Source feeds can change or die any day; `pnpm --filter @ada/api sources:check --all` is the health check to rerun before launch.

**Owner decisions.**
1. **Written permission** (28 enabled sources flagged "written permission recommended": cyprus-today, detay-kibris, gundem-kibris, haberkibris, kibris-postasi, kibris-time, kibrisin-sesi, kibris-turk, halkin-sesi, hurriyet, milliyet, sozcu, cumhuriyet, ntv, cnn-turk, vatan, mynet, ensonhaber, internethaber, gzt, hurriyet-kelebek, bloomberg-ht, ekonomim, dunya-gazetesi, a-spor, ntv-spor, log, mynet-magazin) and 15 enabled sources set to link-only because their terms ban bots/aggregation (star-kibris, haberturk, bbc-news, bbc-sport, guardian, npr, euronews-en, al-jazeera-en, independent, sky-news, bloomberg, sky-sports, the-verge, techcrunch, bbc-turkce). Send the courtesy/permission notices (`docs/REQUESTS.md`, `docs/CONTENT-POLICY.md`); disable any source on objection. The ToS check was an automated keyword scan, not legal review.
2. **AI per source:** AI is ON by default for sources whose policy allows excerpts/AI (owner decision, logged in DEVIATIONS.md, reversible in `/admin` > Settings and per source); link-only and AI-restricted sources stay off.
3. **Anthropic key (optional):** not needed; without it the local model (Ollama) writes the summaries. A key only upgrades high-priority stories.
4. **Financial Mirror / Ekonomi Kıbrıs** are disabled (403 / dead); decide whether to ask for access or replace with another economy source.
5. **Missing KKTC outlets** (Havadis, Volkan, Diyalog, Politika, Afrika, Kıbrıs Telgraf, Yenigün): give feed URLs or contact the publishers if you want them.

**Duplicates, independent re-read (quality-verify, 2026-12-06).** 20 multi-source clusters: 15 clean, 2 mild timeline over-merges, 1 uncertain, 1 real false merge (day-end price item chained across days; fixed with the `direction-conflict` rule). 60 nearest non-merged cross-source pairs (within 18 h): about 50 are the same event still shown as separate stories (Ford recall 4 stories, Sakarya brawl, Denizli stove deaths, BBC News vs BBC Türkçe, TR/EN China visa). The labelled recall (0.79) understates the visible duplicate rate; duplicates are NOT eliminated. The judge (on by default when Ollama is up) accepted 109 of 135 borderline pairs in the real-corpus replay (6,436 -> 6,369 stories); the replay was stopped early, so the corpus-wide post-judge count is not measured. Next step: a story-level merge pass. Details: docs/DEDUPE.md section 7.

## Free local AI

Free, key-less, runs through the same gates as Claude (docs/LOCAL-AI.md). Default `qwen3:8b` + `bge-m3` on Ollama (`ADA_LLM_PROVIDER=auto`: Claude only for high-priority items if a key exists, else local, else extractive).

| Verified | Evidence |
|---|---|
| 150 real clusters: 113 AI-published, 17 refused (G3/G4), 18 not eligible, 2 gate failures -> extractive | `.tmp/local-ai/enrich150-stats.json`, 7,742 s (about 70 stories/hour) |
| Independent grading of 30 random outputs: faithfulness 4.07, fluency 3.47, neutrality 4.73, usefulness 2.87; 33% have a defect, 2 real fabrications | docs/LOCAL-AI.md 6.4 |
| Capacity: about 1,700 stories/day (web budget), about 2,200 (dedicated worker); corpus peaks at 1,500-2,000/day | docs/LOCAL-AI.md 5 |
| Gates: `pnpm -r typecheck` green, `pnpm test` shared 154 / mobile 151 / web 177 / api 1,283, `pnpm lint` exit 0, `check:colors` OK, `pnpm smoke` 86/86 | quality-verify |

Worse than Claude (honest): fluency (about 1.3 points), usefulness (vague or wrong sub-story), a third of outputs carry a small distortion that no gate catches (dropped qualifier, wrong tense, invented intent), only 25-30% get "why it matters", about 25% of clusters end up extractive.
What the owner must keep running: Ollama on an always-on machine (or a GPU box via `ADA_LLM_BASE_URL`). When it is off: the site keeps working with extractive text and algorithmic dedupe; the queue resumes by itself. Guide: docs/OWNER-GUIDE.tr.md section 4.

