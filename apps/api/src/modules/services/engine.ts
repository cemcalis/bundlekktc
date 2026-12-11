/** Read-through snapshot engine: fresh -> serve; expired -> refresh (single flight); upstream down -> stale snapshot. */
import { AppError } from "../../lib/errors";
import { type Clock, systemClock } from "../../lib/time";
import type { Snapshot, SnapshotStore } from "./store";

export interface FetchedValue<T> {
  data: T;
  source: string;
  /** How long this value stays fresh. */
  ttlMs: number;
  /** Provider may flag its own staleness (e.g. a bulletin older than the allowed age). */
  stale?: boolean;
}

export interface EngineOptions {
  store: SnapshotStore;
  clock?: Clock;
  /** Inline refresh deadline before falling back to the stale snapshot. */
  refreshTimeoutMs?: number;
  log?: { warn: (o: object, m?: string) => void };
}

export interface ServedValue<T> {
  data: T;
  source: string;
  fetchedAt: string;
  stale: boolean;
}

export class SnapshotEngine {
  private store: SnapshotStore;
  private clock: Clock;
  private inflight = new Map<string, Promise<Snapshot>>();
  private refreshTimeoutMs: number;
  constructor(private o: EngineOptions) {
    this.store = o.store;
    this.clock = o.clock ?? systemClock;
    this.refreshTimeoutMs = o.refreshTimeoutMs ?? 10_000;
  }

  private serve<T>(s: Snapshot): ServedValue<T> {
    return { data: s.data as T, source: s.source, fetchedAt: s.fetchedAt, stale: s.stale || s.failures > 0 };
  }

  /** Force a refresh (scheduler). Never throws; returns whether it succeeded. */
  async refresh<T>(kind: string, key: string, fetcher: () => Promise<FetchedValue<T>>): Promise<boolean> {
    try {
      await this.doRefresh(kind, key, fetcher);
      return true;
    } catch {
      return false;
    }
  }

  private doRefresh<T>(
    kind: string,
    key: string,
    fetcher: () => Promise<FetchedValue<T>>,
  ): Promise<Snapshot> {
    const id = `${kind}\u0000${key}`;
    const existing = this.inflight.get(id);
    if (existing) return existing;
    const p = (async () => {
      try {
        const v = await fetcher();
        const now = this.clock.now();
        const snap: Snapshot = {
          kind,
          key,
          data: v.data,
          source: v.source,
          fetchedAt: new Date(now).toISOString(),
          validUntil: new Date(now + v.ttlMs).toISOString(),
          failures: 0,
          lastError: null,
          stale: v.stale ?? false,
        };
        await this.store.put(snap);
        return snap;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.o.log?.warn({ kind, key, err: msg }, "service refresh failed");
        await this.store.markFailure(kind, key, msg);
        throw err;
      } finally {
        this.inflight.delete(id);
      }
    })();
    this.inflight.set(id, p);
    // avoid unhandled rejection noise when nobody awaits (background refresh)
    p.catch(() => undefined);
    return p;
  }

  async get<T>(kind: string, key: string, fetcher: () => Promise<FetchedValue<T>>): Promise<ServedValue<T>> {
    const snap = await this.store.get(kind, key);
    const now = this.clock.now();
    if (snap && Date.parse(snap.validUntil) > now && snap.failures === 0) return this.serve<T>(snap);
    try {
      const fresh = await withTimeout(this.doRefresh(kind, key, fetcher), this.refreshTimeoutMs);
      return this.serve<T>(fresh);
    } catch (err) {
      const after = await this.store.get(kind, key);
      if (after) return { ...this.serve<T>(after), stale: true };
      throw new AppError("unavailable", `${kind} data is temporarily unavailable`, {
        reason: err instanceof Error ? err.message : String(err),
      });
    }
  }

  /** Last stored value without triggering a refresh. */
  async peek<T>(kind: string, key: string): Promise<ServedValue<T> | null> {
    const s = await this.store.get(kind, key);
    return s ? this.serve<T>(s) : null;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([
    p,
    new Promise<never>((_, rej) => {
      t = setTimeout(() => rej(new Error(`refresh timed out after ${ms}ms`)), ms);
    }),
  ]).finally(() => clearTimeout(t));
}
