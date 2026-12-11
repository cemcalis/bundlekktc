/** Shared presets for @fastify/rate-limit (route-level `config.rateLimit`). */
export interface RateLimitPreset {
  max: number;
  timeWindow: string;
}
export const rateLimits = {
  global: { max: 300, timeWindow: "1 minute" },
  read: { max: 120, timeWindow: "1 minute" },
  search: { max: 60, timeWindow: "1 minute" },
  write: { max: 30, timeWindow: "1 minute" },
  ai: { max: 10, timeWindow: "1 minute" },
  auth: { max: 10, timeWindow: "5 minutes" },
  image: { max: 600, timeWindow: "1 minute" },
  admin: { max: 120, timeWindow: "1 minute" },
} as const satisfies Record<string, RateLimitPreset>;
export type RateLimitName = keyof typeof rateLimits;
export const rateLimitRoute = (name: RateLimitName) => ({ config: { rateLimit: rateLimits[name] } });
/** Options for app.register(rateLimit, globalRateLimitOptions). */
export const globalRateLimitOptions = {
  ...rateLimits.global,
  allowList: ["127.0.0.1", "::1"],
  addHeadersOnExceeding: {
    "x-ratelimit-limit": true,
    "x-ratelimit-remaining": true,
    "x-ratelimit-reset": true,
  },
  addHeaders: {
    "x-ratelimit-limit": true,
    "x-ratelimit-remaining": true,
    "x-ratelimit-reset": true,
    "retry-after": true,
  },
};
