import { LOW_FREQUENCY_KINDS } from "./normalize";
import type { SourceRecord } from "./registry";

export const MAX_BACKOFF_MS = 6 * 3600_000;
export const BLOCKED_RECHECK_MS = 24 * 3600_000;
export const AUTO_DISABLE_AFTER_DAYS = 7;

/** +-ratio random spread so feeds do not hit hosts in lockstep. */
export function withJitter(ms: number, random: () => number = Math.random, ratio = 0.1): number {
  return Math.round(ms * (1 + (random() * 2 - 1) * ratio));
}

/** Delay until the next fetch: the feed interval, doubled per consecutive failure (cap 6 h). */
export function nextDelayMs(
  intervalMin: number,
  failCount: number,
  random: () => number = Math.random,
): number {
  const base = Math.max(1, intervalMin) * 60_000;
  const backed = failCount > 0 ? Math.min(MAX_BACKOFF_MS, base * 2 ** Math.min(failCount, 8)) : base;
  return withJitter(Math.max(backed, base), random);
}

/** How long without any new item before a source looks dead (low-frequency kinds get 21 days). */
export function staleThresholdDays(kind: string): number {
  return LOW_FREQUENCY_KINDS.has(kind) ? 21 : 3;
}

export interface HealthReport {
  sourceId: string;
  name: string;
  enabled: boolean;
  status: string;
  consecutiveFailures: number;
  lastSuccessAt: string | null;
  lastItemAt: string | null;
  lastError: string | null;
  staleDays: number | null;
  stale: boolean;
  /** Suggestion only: the admin decides (auto-disable never happens silently). */
  suggestDisable: boolean;
  reasons: string[];
}

const DAY = 86_400_000;

export function assessHealth(s: SourceRecord, now: number): HealthReport {
  const reasons: string[] = [];
  const lastOk = s.lastSuccessAt ? Date.parse(s.lastSuccessAt) : null;
  const lastItem = s.lastItemAt ? Date.parse(s.lastItemAt) : null;
  const staleDays = lastItem ? Math.floor((now - lastItem) / DAY) : null;
  const stale = staleDays !== null ? staleDays >= staleThresholdDays(s.config.kind) : false;
  const failingDays = s.consecutiveFailures > 0 ? (lastOk ? (now - lastOk) / DAY : null) : 0;
  if (s.status === "blocked") reasons.push("bot challenge: unavailable (never bypassed)");
  if (failingDays !== null && failingDays >= AUTO_DISABLE_AFTER_DAYS && s.consecutiveFailures >= 5)
    reasons.push(
      `failing for ${Math.floor(failingDays)} days (${s.consecutiveFailures} consecutive failures)`,
    );
  if (failingDays === null && s.consecutiveFailures >= 10) reasons.push("never succeeded");
  if (stale) reasons.push(`no new item for ${staleDays} days`);
  return {
    sourceId: s.id,
    name: s.config.name,
    enabled: s.enabled,
    status: s.status,
    consecutiveFailures: s.consecutiveFailures,
    lastSuccessAt: s.lastSuccessAt,
    lastItemAt: s.lastItemAt,
    lastError: s.lastError,
    staleDays,
    stale,
    suggestDisable: s.enabled && reasons.some((r) => !r.startsWith("bot")),
    reasons,
  };
}
