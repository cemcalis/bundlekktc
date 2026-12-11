# Ada — Architecture

> Owner: architect. Binding companions: `docs/BRIEF.md` (§0, 5-10, 12, 15-17), `docs/CONTENT-POLICY.md`, `docs/REQUESTS.md`. Code is the contract: `packages/shared/src/{contract,constants,client,i18n}`, `apps/api/src/db`. Where this file and the code disagree, the code wins; fix the file. Last updated 2026-11-26.

## 1. System diagram

```
 owner sources (user.json) + catalog (kktc-*.json)             publishers (RSS / wp-json / HTML)
          |  syncSources()                                          |  conditional GET, robots, SSRF-safe
          v                                                         v
 +---------------------------------------- apps/api (Fastify 5, one process) ----------------------------------------+
 |  scheduler (lib)                                                                                                  |
 |   ingest -> normalize -> dedupe -> cluster -> enrich(AI, gated) -> rank -> publish -> seo / social / push         |
 |     |                                   |            |                         |            |                      |
 |  sources, source_feeds,            stories,      ai_outputs,              heat, breaking   sitemaps, IndexNow,    |
 |  ingest_runs, articles,            story_*,      digests                  featured         social_posts, push     |
 |  article_images                    topics                                                                         |
 |  SQLite (WAL) + FTS5 over Turkish-folded text   <-- single writer process, better-sqlite3, Drizzle                |
 |  HTTP /v1/*  (zod type-provider, OpenAPI /docs)   images proxy (/v1/img, signed)   og/social renderer (satori)    |
 +-----------------------------------------------------------------------------------------------------------------+
        ^ bearer admin token (server side only)      ^ public GET (ETag, s-maxage)          ^ device bearer (lazy)
        |                                            |                                       |
  apps/web (Next 16, SSR/ISR, /admin cookie) <-------+--------------- apps/mobile (Expo, iOS+Android, offline store)
        |  /api/* rewrite -> API origin; sitemaps, robots, RSS, JSON-LD rendered in initial HTML
        v
  Google / Bing (IndexNow) / Instagram / Facebook / WhatsApp (dry-run by default) / Expo push / Web Push
```

One process owns the database (SQLite WAL, single writer). Everything long-running is a `Scheduler` job (lib) reading rows by state predicate, so a restart loses nothing and every stage is idempotent.

## 2. Pipeline (pull-based, state in the database)

| # | Stage | Input predicate | Output | Module |
|---|---|---|---|---|
| 1 | **Ingest** | `source_feeds.next_fetch_at <= now` and `sources.status='active'` and `effectiveSourcePolicy.fetchAllowed` | `ingest_runs` row, new/updated `articles` (state `visible`), `article_images` | `ingest` |
| 2 | **Normalize** | inside ingest | HTML->text, entity decode, excerpt clamp (300 hard, 180 display), `title_fold`/`excerpt_fold`, dates to UTC (RFC-822 offset wins; zone-less dates use `KKTC_TIME_ZONE`), slug, `shortId`, `sensitiveClass`, `electionPolitical`, category (feed category, else classifier) | `ingest` + `content/policy` |
| 3 | **Dedupe** | url hash per source, guid, simhash of title+excerpt | skip or `state='duplicate'` | `ingest` |
| 4 | **Cluster** | `articles.story_id IS NULL` | `stories`, `story_articles`, `story_topics`; story fields (`sourceCount`, `firstPublishedAt`, ...) recomputed | `cluster` |
| 5 | **Enrich (AI)** | visible story whose `inputHash` has no `ai_outputs` row and the story is above thresholds (>=2 sources, or featured, or on-demand open) | `ai_outputs` (headline, summary, why, keypoints, synthesis), gated (§6) | `ai`, `content` |
| 6 | **Rank** | every 5 min + on cluster change | `stories.heat`, `isBreaking`, `isFeatured`, popularity | `rank` |
| 7 | **Publish** | story/article newly visible or changed | `indexable` decision, `updated_at`, sitemap day files, IndexNow ping, cache purge hints | `seo` |
| 8 | **Distribute** | breaking/featured/digest events | `social_posts` (dry-run default), `notification_log` + push, short links | `social`, `push` |

Rules: no stage blocks another; each stage reads only rows it owns the predicate for; every stage is safe to run twice. Breaking = multi-source (>=2 credible sources or one official source), never for sensitive classes or election-political items (CONTENT-POLICY §6, §9, §10).

## 3. Data model overview (`apps/api/src/db/schema/*.ts`)

IDs are ULID text; timestamps are UTC ISO-8601 text with `Z` (`nowIso()`); booleans 0/1. FTS5 tables are raw SQL (`db/fts.ts`), not in Drizzle.

| File | Tables | Notes |
|---|---|---|
| `sources.ts` | `sources`, `source_feeds`, `ingest_runs` | `sources.config` = full unified `SourceConfig` JSON; hot policy columns denormalized (`reuse`, `ai_processing`, `status`...). JSON files seed it; admin edits and takedown flags persist |
| `articles.ts` | `articles`, `article_images` | `title` verbatim, `excerpt` <=300; `short_id` unique (8 chars [0-9a-z]); `(source_id,url_hash)` unique; `state` visible/hidden/taken_down/duplicate; images carry `allowed` (policy verdict) |
| `stories.ts` | `stories`, `story_articles`, `topics`, `story_topics`, `article_topics`, `entities`, `article_entities` | story = cluster; `heat`, `is_breaking`, `is_featured`, `sensitive_class`, `election_political`, `ai_blocked` |
| `ai.ts` | `ai_outputs`, `ai_usage_daily`, `digests` | `ai_outputs` unique on (kind, subject, inputHash, model, promptVersion) = cache; `status`, `gates`, `grounding_score`, `review_state`, `report_count`, tokens, cost |
| `profile.ts` | `devices`, `follows`, `mutes`, `bookmarks`, `history`, `push_tokens`, `notification_log` | device token stored as SHA-256 only; `notification_log.local_day` drives the 3/day cap |
| `social.ts` | `social_posts`, `social_assets`, `short_links`, `link_clicks` | clicks hold no IP/UA, only a coarse class |
| `analytics.ts` | `analytics_events_raw`, `analytics_daily` | raw rows <=90 days, hashed actor, daily salt |
| `services.ts` | `service_snapshots` | last good payload per (kind,key) + staleness |
| `moderation.ts` | `takedowns`, `corrections`, `reports`, `moderation_log` | takedown `interim_due_at` = receivedAt + 24 h |
| `admin.ts` | `sponsors`, `admin_sessions`, `settings` | `admin_sessions` is reserved (v1 uses a stateless web cookie, §10) |

Feed index set: `articles_feed_idx(state,region,category,published_at)`, `stories_feed_idx(state,region,category,last_published_at)`, `stories_heat_idx(state,region,heat)`, `stories_latest_idx`, `stories_breaking_idx`, `stories_featured_idx`, `articles_day_idx`, `articles_source_pub_idx`, `story_topics_topic_idx`.

**FTS rules** (verified, BRIEF §0a): `unicode61` does not fold dotless i. Therefore (a) writers set `title_fold`/`excerpt_fold` (articles) and `title_fold`/`body_fold` (stories) with `foldTr` (`foldArticleColumns()`), (b) triggers (external-content FTS5, one UPDATE trigger with ordered delete-then-insert) index only `state='visible'` rows, (c) queries go through `buildMatchQuery()` (fold, quote every token, prefix on the last, so FTS operators in user input are inert). Never `VACUUM` without `rebuildFts()` (rowid-keyed).

`createTestDb()` (db/testing.ts) = in-memory DB + schema via `drizzle-kit/api` + FTS; `seedDemo()` inserts 6 fictional demo sources, 12 stories (22 articles; kktc/tr/world; 7 categories; 1 breaking, 2 featured, 1 health-sensitive, 1 election), AI summaries for 6, one digest. `pnpm --filter @ada/api db:push` (drizzle-kit push + FTS), `db:init`, `seed:demo`.

## 4. Page models and feed-card mapping

| Page | URL | Data | Indexable when |
|---|---|---|---|
| **Article page** | `/{category}/{slug}-{shortId}` | `ArticleDetail`: neutral headline + original, source credit + time, proxied hero, **summary lead** (AI or extractive), key points (with evidence), own-words body (synthesis, only when material is enough), Story back-link, two outbound CTAs (UTM), related, breadcrumbs, `seo` | unique AI summary or >=600 own chars, plus image or branded fallback, source allows AI/snippets, not sensitive, not election-political; else `noindex,follow` + canonical to the Story |
| **Story page** | `/haber/{slug}-{shortId}` | `StoryDetail`: synthesis, timeline, sources + first reporter, headline comparison, links to every Article page and publisher, related stories | >=1 gated AI text or >=2 sources with excerpts |
| Hubs | `/{category}`, `/konu/{slug}`, `/ilce/{id}`, `/kaynak/{id}`, `/arsiv/YYYY/MM/DD`, `/ozet/{date}/{sabah\|aksam}`, `/rehber/*` | `StoryListing` / `ArticleListing` (+`ListingMeta.seo`) | never for filtered/paginated-beyond-crawl or search URLs |

Helpers (shared): `articlePath()`, `storyPath()`, `parseSlugId()` (suffix = last 8 chars after the final hyphen), `RESERVED_TOP_LEVEL_WORDS` (category slugs never collide; tested). Lookup is always by `shortId`; a wrong slug 301s to the canonical path; hidden/taken-down items return 410. Slugs are immutable after publication.

**Card mapping**: feeds contain `StoryCard` only (deduplicated). A card opens `StoryCard.path` (`/haber/...`); `leadArticlePath` is the Article page of the lead article (share fallback, sitemap parity). An `ArticleCard` appears only in source hubs, archive, search and inside Story pages; it opens its own Article page and never the publisher. Publisher URLs appear only in `Outbound` (button "Siteye git" + "Devamını oku: {domain}"). `Headline{text, original, isAi}` is on every card: the "Orijinal başlık" toggle is permanent. `StoryCard.reason` (`FeedReason`) must be true for the viewer (improvement #17).

## 5. API surface (`/v1`, JSON, cursor pagination, errors `{error:{code,message,details?,requestId?}}`)

Cache column: S = shared cache OK (`public`), P = `private, no-store, Vary: Authorization`. All GETs send ETag (`lib/http-cache`). Typed client: `createApiClient` in `@ada/shared` covers every row marked (c).

| Endpoint | Consumer | Auth | Cache |
|---|---|---|---|
| `GET /config` (c) | web, mobile | none | S max-age 300, swr 3600 |
| `GET /feed/home?region&district` (c) | web, mobile | optional device (adds `reason`) | S 30/s-maxage 60/swr 300; P when token |
| `GET /feed/stories?region&district&category&sort&cursor` (c `latest`) | web, mobile | optional | as home |
| `GET /feed/breaking`, `GET /feed/for-you` (c) | mobile, web | none / **required** | S 30 / P |
| `GET /categories/:slug/stories`, `/topics/:slug/stories`, `/districts/:id/stories` (c) | web, mobile | optional | S 60/swr 300 |
| `GET /sources`, `/sources/:id`, `/sources/:id/articles`, `/topics`, `GET /archive/:date` (c) | web, mobile | none | S 60/swr 300 (archive past days: 1 d) |
| `GET /stories/:ref`, `GET /articles/:ref` (c; `ref` = shortId or `slug-shortId`) | web (SSR), mobile | none (story: optional) | S max-age 60, s-maxage 300, swr 86400; 410 no-store |
| `GET /search?q&type&...`, `GET /search/suggest?q` (c) | web, mobile | none | S 30 |
| `GET /services/{weather,fx,gold,prayer,pharmacies,holidays,emergency,outages}` (c) | web, mobile | none | S: weather 600, fx/gold 300, pharmacies 1800, prayer/holidays/emergency 86400 |
| `GET /digest/today`, `GET /digest/:date/:edition` (c) | web, mobile | none | S 300; past editions immutable |
| `POST /devices` (c, **lazy**), `GET/PATCH/DELETE /devices/me`, `GET /devices/me/export` (c) | mobile, web | none (create) / device | P |
| `GET/PUT/DELETE /devices/me/{follows,mutes,bookmarks}`, `GET/POST/DELETE /devices/me/history`, `PUT/DELETE /devices/me/push-token` (c) | mobile, web | device | P |
| `POST /ask` (c) | mobile, web | none; `consent:true` required; rate-limited | no-store |
| `POST /events` (c) | web, mobile | none (analytics id, not the device token) | no-store |
| `POST /reports`, `POST /takedowns`, `GET /corrections` (c) | web, mobile | none | no-store / S 300 |
| `GET /img/:id/:w.:ext?sig=&exp=` | web, mobile, social | HMAC signature | S 1 y immutable |
| `GET /og/story/:shortId.png`, `/og/article/:shortId.png`, `/og/category/:slug.png`, `/og/rehber/:kind.png`; `GET /l/:code` | web meta, social | none | S 1 d / `/l` 302 no-store |
| `/sitemaps/*`, `/robots.txt` data, `/feed/*.xml\|json` data, `POST /indexnow` internal | web | none / internal | S 60 (today), immutable (past) |
| `/admin/*` (sources, policy, stories, social queue, digest, alerts, analytics, health, takedowns, corrections) | web `/admin` | **Bearer ADA_ADMIN_TOKEN** | no-store |
| `GET /health`, `/ready`, `/docs`, `/docs/json` | ops | none | no-store |

Bearer device token: `Authorization: Bearer <token>`. 401 `unauthorized`, 429 `rate_limited` with `Retry-After`, 410 `gone`, 403 `consent_required` (Ask without consent). Clients send `Accept-Language`; `resolveLocale()` picks a locale. Locale list, RTL flags and the fallback chain (user -> en -> tr) ship in `config.locales`.

**Tabs** (research §8): `Akış` (feed), `Rehber`, `Keşfet` (sources, topics; becomes `Kısa` when `config.tabs[kisa].enabled`), `Ara`, `Ben`. Defaults: kisa disabled.

**P0 improvements supported by the contract**: #1 district (`prefs.district`, `config.districts`, `home?district`), #2 Story page (`firstReporter`, `timeline`, `headlineComparison`), #3 evidence (`KeyPoint.evidence` min 1), #4 permanent original toggle, #5 refuse-when-thin (`AiText.reason`), #6 Ask (`AskResponse`, citations), #7 digest script for on-device TTS, #9 `whatsappText`, #11 short links + `link_clicks`, #12 `stale/fetchedAt/verifiedAt` on every service payload, #16 notification contract (`maxPerDay<=3`, quiet hours, `collapseKey`), #17 `FeedReason` + mutes, #21 `AiText.label`, #22 `Outbound`, #24 election mode + `SensitiveClass`, #25 `ingest_runs` for the health board.

## 6. Module ownership and exact interfaces

Modules live in `apps/api/src/modules/<name>/`, mounted by autoload (`index.ts` default-exports a `FastifyPluginAsyncZod`). Cross-module calls go through the pure functions below (`modules/<name>/service.ts`), never through HTTP and never by reaching into another module's tables for writes. `deps = { db: AdaDb; config: Config; clock: Clock; log: Logger }`. Lib (platform-libs): `safeFetch`, `RobotsClient`, `Scheduler`, `signImageUrl`, `buildExcerpt`, `parseFeedDate`, `errors`, `sendCacheable`.

| Module | Owns (tables / routes) | Exposes to other modules (`service.ts`) |
|---|---|---|
| `ingest` | sources*, source_feeds, ingest_runs, articles (insert), article_images | `syncSources(deps, dir): Promise<SyncReport>`; `ingestFeed(deps, feedId): Promise<IngestRunResult>`; `setSourcePolicy(deps, id, patch: Partial<SourceConfig['license'\|'images'\|'content']>, actor): void`; `pauseSource(deps, id, reason, actor): void` |
| `content` | policy, article extraction cache, synthesis | `clampExcerpt(text: string, p: EffectiveSourcePolicy, display?: boolean): string`; `canUseImage(p: EffectiveSourcePolicy, kind: 'feed'\|'og'\|'social'): boolean`; `canAutopost(subject: { story: StoryRow; sources: SourceConfig[]; electionMode: boolean }): { ok: boolean; reasons: string[] }`; `aiAllowed(subject): { ok: boolean; reasons: string[] }`; `classifySensitive(title: string, excerpt: string): SensitiveClass \| null`; `fetchPrivateText(deps, articleId): Promise<string \| null>` (only if `articleTextForAI`) |
| `cluster` | stories, story_articles, story_topics, article_topics, entities | `assignToStory(deps, articleId): Promise<{ storyId: string; created: boolean }>`; `recomputeStory(deps, storyId): void`; `mergeStories(deps, fromId, intoId, actor): void`; `detachArticle(deps, articleId, actor): void` |
| `rank` | stories.heat/breaking/featured | `recomputeRanking(deps): { breaking: string[] }`; `selectHighlights(deps, scope: FeedScope, n: number): StoryRow[]`; `isBreakingCandidate(deps, storyId): boolean` |
| `ai` | ai_outputs, ai_usage_daily, digests, `/ask` | `interface LlmProvider { complete(req: LlmRequest): Promise<LlmResult>; name: string }` (`AnthropicProvider`, `ExtractiveProvider`); `ensureStoryAi(deps, storyId, opts?: { onDemand?: boolean }): Promise<StoryAi>`; `ensureArticleAi(deps, articleId): Promise<ArticleAi>`; `buildDigest(deps, date: string, edition: 'morning'\|'evening'): Promise<DigestRow>`; `answerAsk(deps, req: AskRequest): Promise<AskResponse>`; `revertAi(deps, outputId, reason, actor): void`; `recordReport(deps, target, actorHash): { reverted: boolean }` |
| `feed` | public read routes | `toStoryCard(row: StoryRow, ctx: CardCtx): StoryCard`; `toArticleCard(row: ArticleRow, ctx: CardCtx): ArticleCard`; `loadStoryDetail(deps, shortId, ctx): StoryDetail \| null`; `loadArticleDetail(deps, shortId, ctx): ArticleDetail \| null` (`CardCtx = { locale; device?: DeviceCtx; now: Date; electionMode: boolean }`) |
| `search` | `/search`, `/search/suggest` | `searchStories(deps, q: SearchQuery, ctx): SearchResponse` |
| `images` | `/img/*` | `imageRefFor(deps, articleId, alt: string): ImageRef \| null` (only `allowed` images, signed); `purgeImages(deps, scope: { sourceId?: string; articleId?: string }): number` |
| `profile` | devices, follows, mutes, bookmarks, history; `/devices/*` | `resolveDevice(deps, bearer: string \| undefined): DeviceRow \| null`; `createDevice(deps, input: DeviceCreate): DeviceCreated`; `deleteDevice(deps, id): void`; `exportDevice(deps, id): DeviceExport`; `runRetention(deps, now: Date): RetentionReport` |
| `push` | push_tokens (send side), notification_log | `maybePushBreaking(deps, storyId): Promise<PushDecision>` (consults `canAutopost`, caps, quiet hours, `collapseKey = story:<id>`); `pushDigest(deps, digestId): Promise<number>` |
| `social` | social_*, short_links, link_clicks, `/og`, `/l` | `renderCard(deps, subject: SocialSubject, fmt: CardFormat, variant: 'light'\|'dark'): Promise<Buffer>`; `enqueuePost(deps, input: EnqueueInput): PostRow` (state `blocked` with `blockedReason` when `canAutopost` fails); `shortLinkFor(deps, subject, channel): { code: string; url: string }`; `publishDue(deps): Promise<number>` |
| `services` | service_snapshots, `/services/*` | `getService<K extends ServiceKind>(deps, kind: K, key?: string): Promise<ServicePayload<K>>` (never throws: stale snapshot or typed empty state) |
| `analytics` | analytics_*, `/events` | `recordEvents(deps, batch: EventBatch, day: string): number`; `rollupDaily(deps, day: string): void`; `trackServerEvent(deps, name, props)`; `runRetention(deps, now)` |
| `seo` | sitemaps data, IndexNow, slug service | `indexabilityOf(subject: StoryRow \| ArticleRow, policy): { indexable: boolean; robots: string; reasons: string[] }`; `uniqueShortId(deps, table: 'articles'\|'stories'): string`; `sitemapDay(deps, kind: 'articles'\|'stories'\|'news'\|'images', ymd: string): SitemapEntry[]`; `pingIndexNow(deps, urls: string[]): Promise<void>` |
| `admin` | `/admin/*`, takedowns, corrections, moderation_log, settings | `logModeration(deps, e: { actor; action; subjectKind; subjectId?; reason?; detail? }): void`; `applyTakedown(deps, id, actor): Promise<void>` (disable source / hide items / purge images / revert AI, all in one transaction + `moderation_log`); `getSetting<T>(deps, key, fallback: T): T`; `isElectionMode(deps): boolean` (env OR setting) |
| `legal-pages` | static legal data | `legalPage(slug: string, locale: Locale): { title: string; html: string } \| null` |

Shared (architect, additive changes via REQUESTS): `@ada/shared` contract/constants/client/i18n, `apps/api/src/db/**`. Placeholders to fill (see §14).

## 7. AI pipeline and legal gates

Providers: `AnthropicProvider` (haiku for bulk, sonnet for digest/Ask) and `ExtractiveProvider` (no key, also the fallback for every gate failure). Cost: only clusters above thresholds, `ai_outputs` cache by `inputHash`, daily budget in `ai_usage_daily` (`ADA_AI_DAILY_BUDGET_USD`), prompt caching for the fixed system prompt.

```
story -> [G1 source] -> [G2 topic] -> [G3 election] -> [G4 evidence] -> LLM (T<=0.2, structured) -> [G5 grounding]
      -> [G6 overlap] -> [G7 size/format] -> [G8 neutrality] -> [G9 attribution] -> ai_outputs.status='ok' (else extractive/refused)
```

| Gate | Rule (CONTENT-POLICY) | Failure result |
|---|---|---|
| G1 source | every input article's source passes `effectiveSourcePolicy.aiAllowed` (reuse `snippet+ai+*`, `aiProcessing!=none`, no TDM/`ai-train=no`); items of other sources never reach the LLM | drop those items; if none remain -> `extractive` reason `source_policy` |
| G2 topic | story `sensitiveClass` in the "extractive-only" table (§6) -> no AI text, no why-it-matters | `extractive` reason `sensitive` |
| G3 election | `isElectionMode` and (`electionPolitical` or class `election`) -> no AI rewrite, no why-it-matters, Ask refuses | `extractive` reason `election` |
| G4 evidence | not (one source with excerpt < 120 chars) and no material conflict between sources | `refused` reason `thin` / `conflict`; UI: "Bu haber için yeterli bilgi yok." |
| G5 grounding | every number, date, proper noun, organization in the output appears in the inputs (foldTr comparison); `grounding_score` stored | `extractive` reason `gate` (gate `grounding`) |
| G6 overlap | no run of >=8 consecutive words copied from any input excerpt (all AI text incl. synthesis) | regenerate once, then `extractive` |
| G7 size | summary <=60 words, <=5 key points <=18 words, synthesis 150-350 words; every key point has >=1 evidence article id | regenerate once, then `extractive` |
| G8 neutrality | no term from `apps/api/data/policy/contested-terms.json` in the AI's own voice; no speculation/cause/prediction/opinion lexicon | `extractive` (gate `neutrality`) |
| G9 attribution | claims carry attribution ("X'e göre"); neutral headline keeps subject, attribution and every fact of the original, adds none | keep original headline (`isAi=false`) |

Inputs are headline + excerpt + source name + time only (CONTENT-POLICY §5.1). **Reconciliation**: BRIEF §5 also allows privately fetched article text as model input; that path is OFF unless `effectiveSourcePolicy.articleTextForAI` (needs `aiProcessing=article-text`, `fetchArticleForAI`, robots allow, no `ai-train=no`), and no catalog source qualifies. After the gates, `ai_outputs.status` is one of `ok | extractive | refused | failed | reverted`; clients only ever see `ok` text plus the label ("AI özeti"), explainer and source count. **Reports**: `POST /reports` with `targetKind=ai_text` increments `report_count`; 3 reports or one editor flag -> `status='reverted'`, `review_state='flagged'`, extractive fallback, entry in `corrections` when the public text changed. **Ask**: answers only from stored story headlines/excerpts, always cites >=1 story, refuses on thin evidence/advice/election/personal data, requires `consent:true`, logs question text 30 days without the device token, not offered on WhatsApp. **Translation** (EN->TR): headline/excerpt only, label "AI çevirisi", link to original. **Digest**: script from published stories that passed the gates; extractive digest when AI is unavailable.

## 8. Election mode (`ADA_ELECTION_MODE` env OR `settings['election.mode']`, either true)

KKTC elections are reported for 6 Dec 2026 (confirm with YSK). Effects: (1) stories/articles with `electionPolitical` or class `election` -> G3 (extractive only, no why-it-matters), (2) `canAutopost` and `maybePushBreaking` refuse them; no social post about parties/candidates, (3) `/ask` refuses electoral-outcome questions with a pointer to the electoral authority, (4) `ConfigResponse.features.electionMode=true` and `electionBanner` = "Seçim dönemi: bu haberler yalnızca kaynaklarından özetlenir." (also `HomeFeed.electionBanner`, `StoryDetail.electionNotice`), (5) breaking requires an official source for results, (6) `indexable` stays true for factual pages but AI-only text is absent, (7) admin shows a red mode chip and logs the toggle in `moderation_log`. Rollback = unset after results are final.

## 9. Privacy design

- **Lazy device creation**: nothing is created on install. `POST /devices` happens on the first follow/mute/bookmark/push opt-in. Anonymous browsing, search, Ask and analytics work without a device. The token is returned once; only `sha256(token)` is stored.
- **Separate rotating analytics id**: the client generates `analyticsId` (random, >=16 chars), rotates it at least every 30 days and on "delete my data"; it is never the device token and the server never joins them. Server stores `actorHash = sha256(analyticsId + HMAC(ADA_ANALYTICS_SECRET, utcDay))`: unlinkable across days. Events carry ids/surface/position only, no free text, no IP; `prefs.analyticsOptOut` and `NEXT_PUBLIC_ANALYTICS_ENABLED` disable it.
- **Delete / export**: `DELETE /devices/me` hard-deletes the device row and (FK cascade) follows, mutes, bookmarks, history, push tokens; `notification_log.device_id` is nulled; returns 204. `GET /devices/me/export` returns `ada.export.v1` with push tokens redacted to a suffix.
- **Retention jobs** (`RETENTION_DAYS`): inactive profile 365 d (`devices.last_seen_at`), push token 60 d without refresh/ok, raw analytics 90 d, `link_clicks` raw 90 d, Ask logs 30 d, articles 90 d (deleted from search/storage; bookmark snapshots keep the snippet only), moderation log 5 y.
- **No personal data outbound**: fetchers send `AdaBot` UA only; images are proxied so reader IP/UA never reach publishers; LLM prompts contain no device data; Ask text is sent only after the first-use consent sheet.
- Consent/legal surfaces (policy pages, privacy labels) are the web/mobile owners' (REQUESTS).

## 10. Caching and ISR

API: see §5 (`Cache-Control` per class, ETag, `304`). Responses that depend on a bearer are `private, no-store`. Hot reads (`config`, `home`, listings, details) also sit behind `LruCache.getOrLoad` (TTL 15-60 s, stale-while-revalidate) keyed by route + normalized query; p95 target <150 ms.

Web (Next 16): server components call the API with `createApiClient({ baseUrl: ADA_API_URL })` and tag fetches `story:<shortId>`, `article:<shortId>`, `hub:<kind>:<slug>`. `revalidate`: home 60 s, hubs 60 s, Story 300 s, Article 300 s (older than 7 days: 3600 s), Rehber pages 600 s, daily archive of past days 86400 s, sitemap today 60 s / past immutable. Unknown shortId -> `notFound()`; API 410 -> HTTP 410 page. Initial HTML contains h1/h2/body/links/JSON-LD (built from `seo` + detail fields). Mobile: TanStack Query persisted cache + `expo-sqlite` last feed/digest/services snapshot (`stale` banner from `fetchedAt`).

## 11. Admin auth

`/admin/login` (web) posts the token; the web server compares it constant-time with `ADA_ADMIN_TOKEN` and sets a **signed httpOnly, SameSite=Strict, Secure (prod) cookie** `{ sid, exp }` signed with `ADA_SESSION_SECRET` (8 h, sliding), plus a CSRF header token = HMAC(sid) required on every mutating admin call. Server actions/route handlers call the API with `Authorization: Bearer <ADA_ADMIN_TOKEN>` (never sent to the browser). API admin routes accept only the bearer token (constant-time compare), are rate-limited, and answer 401 when `ADA_ADMIN_TOKEN` is unset (admin disabled). `admin_sessions` (hashed ids, revocation) is reserved for a later API-issued session mode. Every admin mutation writes `moderation_log`.

## 12. Failure modes

| Failure | Behavior |
|---|---|
| Feed 4xx/5xx/timeout/malformed XML | `ingest_runs.status='error'`, exponential back-off on `next_fetch_at`, 3 consecutive days of 403/410 -> `status='paused'`; admin health board lists last success per source; alarm within 2 intervals |
| Cloudflare/bot challenge, robots now disallows | `status='blocked'`, never bypassed; robots disallow auto-disables the source (CONTENT-POLICY §2) |
| HTML adapter structure change (0 items or all dates invalid) | run marked `error: structure`, previous items stay, admin alarm |
| No `ANTHROPIC_API_KEY`, budget exhausted, provider 5xx | `ExtractiveProvider`; story pages still render (excerpt + sources); retried next cycle |
| Any AI gate fails | extractive fallback; never publish partially checked AI text |
| Service upstream down (weather, fx, pharmacies) | last snapshot with `stale=true`, else typed empty state (never 5xx for Rehber) |
| Push/Meta/WhatsApp adapter unavailable | dry-run/log-only; `notification_log.status`, `social_posts.state='dry_run'/'failed'` |
| SQLite busy/locked | `busy_timeout` 5 s, single writer; scheduler jobs retry; HTTP returns 503 `upstream_unavailable` |
| Process restart | pull-based stages resume from row state; scheduler last-run markers in `settings` |
| Takedown | `applyTakedown` is one transaction (source status, items `taken_down`, image purge, AI revert); pages 410, FTS rows removed by trigger; interim measure due within 24 h of `receivedAt` |
| Contract drift | typed client raises `invalid_response`; fixtures in `packages/shared/test/fixtures` fail CI first |

## 13. KKTC time zone (verified 2026-11-26)

Verdict: **`Europe/Nicosia`** (EET/EEST: UTC+2 in winter, UTC+3 in summer, DST last Sunday of March to last Sunday of October at 01:00 UTC). Evidence: (1) tzdata on this machine: `Asia/Famagusta` and `Europe/Nicosia` both give +0200 EET (15 Jan 2026) and +0300 EEST (15 Jul 2026), DST transitions 29 Mar / 25 Oct 2026; `Europe/Istanbul` is a fixed +03; (2) live check: tak.gov.ct.tr stamped its newest headline 13:18 local at 11:24 UTC on 2026-11-26, i.e. UTC+2; (3) timeanddate.com and Diken report that KKTC held permanent UTC+3 from September 2016 and returned to EET/EEST on 2017-10-29. The two tz zones differ only for 2016-09..2017-10. Constant: `KKTC_TIME_ZONE = "Europe/Nicosia"` (`@ada/shared/constants/time`) with `kktcUtcOffsetMinutes()` and `kktcLocalToUtcIso()` (zone-less html dates, DST-safe). Risk: KKTC has changed the rule before; if it does, change the constant only (all code reads it). Feeds with explicit RFC-822 offsets (`+0200`/`+0300`/`+0000`) are always parsed with the offset, never assumed local.

## 14. Fill-later list and decisions

**Placeholders for module owners**: `packages/shared/src/contract/{social,admin,analytics,seo}.ts` (empty, already re-exported), `apps/api/src/db/schema/*` extensions (add columns via REQUESTS or new files re-exported from `schema/index.ts`), `apps/api/data/policy/contested-terms.json` (editor), `apps/api/data/services/*.json` (services owner), per-module `service.ts` files (§6), `packages/shared/src/i18n/dictionaries/{de,ru,ar,fa,el,fr}.ts` (translation pass; status in `TRANSLATION_STATUS`).

**Decisions**
1. SQLite stays; FTS5 external-content over folded columns; `createTestDb` builds the schema with `drizzle-kit/api` so tests and `db:push` share one source.
2. One Zod 4 `SourceConfigSchema` accepts the legacy BRIEF §12 shape through `normalizeLegacySource` (maps `headline+link` -> `link-only`, derives `tosReviewedAt`/`robotsCheckedAt` from `verified.at`, reads `ai-train=no` and Cloudflare challenges from notes, defaults `aiProcessing=none`) and enforces the legal invariants; `effectiveSourcePolicy()` is the only thing gates may use.
3. Contract uses `shortId` (8 chars [0-9a-z]) as the public handle; ULIDs stay internal.
4. Pull-based pipeline with state predicates instead of an in-memory queue.
5. Admin session is a stateless web cookie; API admin is bearer-only.
6. Locales: all 8 planned codes are valid in contracts (`LocaleSchema`), only `tr`/`en` dictionaries exist; ICU-lite formatter (`{n, plural, ...}`, `{x, select, ...}`) is built in, no new dependency.
7. i18n of API-generated labels (AI label, reasons) comes from the shared dictionary by `Accept-Language`.

**Deviations from BRIEF** (also in `docs/DEVIATIONS.md`): AI summary cap 60 words (CONTENT-POLICY §5.4) instead of 90; article body text for AI is off by default (§5.1 over §5); excerpt hard cap 300 / display 180 enforced in the contract helpers; `packages/shared/tsconfig.json` now includes `test` and DOM lib (client needs `fetch` types); `db:push`/`seed:demo` scripts changed in `apps/api/package.json`; catalog sources resolve to NO AI until an editor approves them (a product-level consequence of the legal rules, see REQUESTS).
