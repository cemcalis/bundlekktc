/**
 * Browser-only stand-in for the `@ada/shared` barrel (next.config.ts: turbopack.resolveAlias, `browser` condition).
 *
 * Why: the barrel re-exports the whole API contract, which is a graph of zod schemas (45 kB gzip) that every
 * route downloaded just to read `brand`, `REGIONS` or `ApiError`. Lighthouse's simulated LCP is bytes-driven
 * (docs/PERFORMANCE.md), so this slice keeps everything zod-free and loads the real API client lazily.
 *
 * Rules: everything exported here is the SAME module instance as the real package (relative re-exports of the
 * zod-free files), so `instanceof ApiError` etc. keep working. Code that needs contract schemas or game helpers
 * imports `@/lib/shared-full` (the real barrel through a relative path), which is only ever reached from lazy routes
 * (games, store). Server rendering is unaffected: the alias is for the browser bundle only.
 */
export * from "../../../../packages/shared/src/brand";
export * from "../../../../packages/shared/src/brand-logo";
export * from "../../../../packages/shared/src/client/errors";
export * from "../../../../packages/shared/src/client/unique";
export * from "../../../../packages/shared/src/constants";
export * from "../../../../packages/shared/src/growth/prompts";
export * from "../../../../packages/shared/src/i18n/format";
export * from "../../../../packages/shared/src/i18n/hint";
export * from "../../../../packages/shared/src/i18n/place";
export * from "../../../../packages/shared/src/i18n/locales";
export * from "../../../../packages/shared/src/text";
export { createApiClient } from "./lazy-client";
