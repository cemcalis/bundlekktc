/**
 * lib barrel. Exports (all pure/injectable; no globals except where noted):
 * - ssrf-safe-fetch: safeFetch(url, opts) SSRF-safe GET/HEAD (IP block, pinned conn, redirect re-check, size/CT caps,
 *   gzip/br, retry/Retry-After), HostLimiter (token bucket + crawl-delay), conditionalHeaders, parseRetryAfter, USER_AGENT.
 * - ip-guard: isBlockedIp / isBlockedIPv4 / isBlockedIPv6.   charset: decodeBody (BOM/header/meta/windows-1254).
 * - robots: RobotsClient(policy/isAllowed/crawlDelay, cached per host), parseRobots, parseXRobotsTag, parseMetaRobots,
 *   parseContentSignal, derivePolicy -> {allowed, crawlDelay, aiTrain, aiInput, search, noarchive, noai, maxSnippet...}.
 * - scheduler: Scheduler (interval/daily-in-tz jobs, jitter, overlap guard, error isolation, SchedulerStore, status(), stop()).
 * - errors: AppError, errors.*, toErrorBody, installErrorHandler(app) -> { error: { code, message, details } }.
 * - ids: ulid() monotonic, shortId(n), monotonicShortId().   time: Clock, systemClock, fakeClock, KKTC_TZ, sleep.
 * - cache: LruCache (TTL, stale-while-revalidate, getOrLoad dedupe).   http-cache: etagOf, cacheControl, sendCacheable (304).
 * - image-sign: signImageUrl / verifyImageParams (HMAC, optional expiry).
 * - html-text: htmlToText, decodeEntities, truncateWords, buildExcerpt (300 stored), displayExcerpt (180), removeJunk.
 * - xml: parseXml, truncateAfterRoot, asArray/textOf/attrOf/pick/atomLink, parseFeedDate (RFC-822/ISO; naive -> KKTC zone).
 * - logger: createLogger, genRequestId.   rate-limit: rateLimits presets, rateLimitRoute(name), globalRateLimitOptions.
 */
export * from "./cache";
export * from "./charset";
export * from "./errors";
export * from "./html-text";
export * from "./http-cache";
export * from "./ids";
export * from "./image-sign";
export * from "./ip-guard";
export * from "./logger";
export * from "./rate-limit";
export * from "./robots";
export * from "./scheduler";
export * from "./ssrf-safe-fetch";
export * from "./time";
export * from "./xml";
