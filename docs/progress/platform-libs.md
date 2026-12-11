# platform-libs progress
- DONE: apps/api/src/lib/* (ssrf-safe-fetch, ip-guard, charset, robots, scheduler, errors, ids, time, cache, http-cache, image-sign, html-text, logger, rate-limit, xml, index barrel w/ README header) + tests in apps/api/test/lib (8 files).
- Verified: pnpm --filter @ada/api typecheck OK; test 101/101 pass; biome check clean on lib + test/lib.
- Deps added via lock script: undici, fast-xml-parser, ulid.
- Notes: safeFetch option `isIpAllowed` lets tests permit loopback (default blocks private ranges); robots treats 5xx/unreachable as disallow, 4xx as allow-all.
