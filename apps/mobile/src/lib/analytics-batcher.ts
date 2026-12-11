import { type EVENT_NAMES, LIMITS } from "@ada/shared";

export type EventName = (typeof EVENT_NAMES)[number];
export type PropValue = string | number | boolean;
export interface QueuedEvent {
  name: EventName;
  at: string;
  props: Record<string, PropValue>;
}

/** Strip anything the /v1/events contract would reject or that could carry personal text. */
export function sanitizeProps(
  props?: Record<string, PropValue | null | undefined>,
): Record<string, PropValue> {
  const out: Record<string, PropValue> = {};
  if (!props) return out;
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || k.length === 0 || k.length > 32) continue;
    if (typeof v === "string") out[k] = v.slice(0, 120);
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean") out[k] = v;
    if (Object.keys(out).length >= 10) break;
  }
  return out;
}

export const ANALYTICS_ID_MAX_AGE_DAYS = 30;

export function shouldRotateId(
  createdAtIso: string | null | undefined,
  now: number,
  days = ANALYTICS_ID_MAX_AGE_DAYS,
) {
  if (!createdAtIso) return true;
  const t = Date.parse(createdAtIso);
  return Number.isNaN(t) || now - t >= days * 86_400_000 || t > now;
}

export interface BatcherOptions {
  send: (events: QueuedEvent[]) => Promise<void>;
  maxBatch?: number;
  maxQueue?: number;
  flushMs?: number;
  now?: () => number;
  /** timer hooks are injectable for deterministic tests */
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
  enabled?: () => boolean;
}

/**
 * Batches analytics events: flushes when `maxBatch` is reached or `flushMs` after the first queued
 * event, retries failed batches (re-queued at the front, bounded by `maxQueue`, oldest dropped).
 */
export function createBatcher(opts: BatcherOptions) {
  const maxBatch = Math.min(opts.maxBatch ?? LIMITS.eventsPerBatch, LIMITS.eventsPerBatch);
  const maxQueue = opts.maxQueue ?? 200;
  const flushMs = opts.flushMs ?? 10_000;
  const now = opts.now ?? Date.now;
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let queue: QueuedEvent[] = [];
  let timer: unknown = null;
  let inFlight: Promise<void> | null = null;

  const schedule = () => {
    if (timer !== null || queue.length === 0) return;
    timer = setTimer(() => {
      timer = null;
      void flush();
    }, flushMs);
  };

  async function flush(): Promise<void> {
    if (inFlight) return inFlight;
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    inFlight = (async () => {
      while (queue.length > 0) {
        const batch = queue.splice(0, maxBatch);
        try {
          await opts.send(batch);
        } catch {
          queue = [...batch, ...queue].slice(-maxQueue);
          break;
        }
      }
    })().finally(() => {
      inFlight = null;
      schedule();
    });
    return inFlight;
  }

  return {
    track(name: EventName, props?: Record<string, PropValue | null | undefined>) {
      if (opts.enabled && !opts.enabled()) return;
      queue.push({ name, at: new Date(now()).toISOString(), props: sanitizeProps(props) });
      if (queue.length > maxQueue) queue = queue.slice(-maxQueue);
      if (queue.length >= maxBatch) void flush();
      else schedule();
    },
    flush,
    size: () => queue.length,
    clear() {
      queue = [];
      if (timer !== null) clearTimer(timer);
      timer = null;
    },
  };
}
