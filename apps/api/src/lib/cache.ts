import { type Clock, systemClock } from "./time";

interface Entry<V> {
  value: V;
  expires: number;
  staleUntil: number;
}
export interface LruOptions {
  max?: number;
  ttlMs?: number;
  /** extra window after ttl during which value is served stale */
  staleMs?: number;
  clock?: Clock;
}
export class LruCache<K, V> {
  private map = new Map<K, Entry<V>>();
  private inflight = new Map<K, Promise<V>>();
  private max: number;
  private ttl: number;
  private stale: number;
  private clock: Clock;
  constructor(opts: LruOptions = {}) {
    this.max = opts.max ?? 500;
    this.ttl = opts.ttlMs ?? 60_000;
    this.stale = opts.staleMs ?? 0;
    this.clock = opts.clock ?? systemClock;
  }
  get size(): number {
    return this.map.size;
  }
  /** Fresh value only. */
  get(key: K): V | undefined {
    const e = this.peek(key);
    return e && e.state === "fresh" ? e.value : undefined;
  }
  /** Value with freshness state (stale entries retained until staleUntil). */
  peek(key: K): { value: V; state: "fresh" | "stale" } | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    const now = this.clock.now();
    if (now >= e.staleUntil) {
      this.map.delete(key);
      return undefined;
    }
    this.map.delete(key);
    this.map.set(key, e); // LRU touch
    return { value: e.value, state: now < e.expires ? "fresh" : "stale" };
  }
  set(key: K, value: V, ttlMs = this.ttl): void {
    const now = this.clock.now();
    this.map.delete(key);
    this.map.set(key, { value, expires: now + ttlMs, staleUntil: now + ttlMs + this.stale });
    while (this.map.size > this.max) {
      const first = this.map.keys().next();
      if (first.done) break;
      this.map.delete(first.value);
    }
  }
  delete(key: K): boolean {
    return this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
  /**
   * stale-while-revalidate: fresh -> return; stale -> return stale and refresh in background;
   * miss -> load (deduplicated across concurrent callers).
   */
  async getOrLoad(key: K, loader: () => Promise<V>, ttlMs?: number): Promise<V> {
    const hit = this.peek(key);
    if (hit?.state === "fresh") return hit.value;
    const load = () => {
      let p = this.inflight.get(key);
      if (!p) {
        p = loader()
          .then((v) => {
            this.set(key, v, ttlMs);
            return v;
          })
          .finally(() => this.inflight.delete(key));
        this.inflight.set(key, p);
      }
      return p;
    };
    if (hit?.state === "stale") {
      load().catch(() => undefined);
      return hit.value;
    }
    return load();
  }
}
