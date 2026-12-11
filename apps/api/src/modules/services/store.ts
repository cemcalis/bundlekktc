/**
 * Snapshot persistence for Rehber services. The SQLite implementation targets the architect's
 * `service_snapshots` table (src/db/schema/services.ts); an in-memory implementation serves tests.
 */
import type { AdaDb } from "../../db";

export interface Snapshot<T = unknown> {
  kind: string;
  key: string;
  data: T;
  source: string;
  fetchedAt: string;
  validUntil: string;
  failures: number;
  lastError: string | null;
  stale: boolean;
}

export interface SnapshotStore {
  get<T = unknown>(kind: string, key: string): Promise<Snapshot<T> | null>;
  put(s: Snapshot): Promise<void>;
  /** Record a failed refresh; returns the updated snapshot (stale=true) or null if none exists. */
  markFailure<T = unknown>(kind: string, key: string, error: string): Promise<Snapshot<T> | null>;
}

export class MemorySnapshotStore implements SnapshotStore {
  readonly map = new Map<string, Snapshot>();
  private k = (kind: string, key: string) => `${kind}\u0000${key}`;
  async get<T>(kind: string, key: string) {
    const s = this.map.get(this.k(kind, key));
    return s ? (structuredClone(s) as Snapshot<T>) : null;
  }
  async put(s: Snapshot) {
    this.map.set(this.k(s.kind, s.key), structuredClone(s));
  }
  async markFailure<T>(kind: string, key: string, error: string) {
    const s = this.map.get(this.k(kind, key));
    if (!s) return null;
    s.failures += 1;
    s.lastError = error.slice(0, 500);
    s.stale = true;
    return structuredClone(s) as Snapshot<T>;
  }
}

interface Row {
  kind: string;
  key: string;
  data: string;
  source: string;
  fetched_at: string;
  valid_until: string;
  failures: number;
  last_error: string | null;
  stale: number;
}

const DDL = `create table if not exists service_snapshots (
  kind text not null, key text not null default 'all', data text not null, source text not null,
  fetched_at text not null, valid_until text not null, failures integer not null default 0,
  last_error text, stale integer not null default 0, primary key (kind, key))`;

const toSnap = <T>(r: Row): Snapshot<T> => ({
  kind: r.kind,
  key: r.key,
  data: JSON.parse(r.data) as T,
  source: r.source,
  fetchedAt: r.fetched_at,
  validUntil: r.valid_until,
  failures: r.failures,
  lastError: r.last_error,
  stale: r.stale === 1,
});

export class SqliteSnapshotStore implements SnapshotStore {
  constructor(private sqlite: AdaDb["sqlite"]) {
    // Idempotent: same shape as the drizzle table, so `db:push` and this agree.
    sqlite.exec(DDL);
  }
  async get<T>(kind: string, key: string) {
    const r = this.sqlite
      .prepare("select * from service_snapshots where kind = ? and key = ?")
      .get(kind, key) as Row | undefined;
    return r ? toSnap<T>(r) : null;
  }
  async put(s: Snapshot) {
    this.sqlite
      .prepare(
        `insert into service_snapshots (kind,key,data,source,fetched_at,valid_until,failures,last_error,stale)
         values (?,?,?,?,?,?,?,?,?)
         on conflict(kind,key) do update set data=excluded.data, source=excluded.source,
           fetched_at=excluded.fetched_at, valid_until=excluded.valid_until, failures=excluded.failures,
           last_error=excluded.last_error, stale=excluded.stale`,
      )
      .run(
        s.kind,
        s.key,
        JSON.stringify(s.data),
        s.source,
        s.fetchedAt,
        s.validUntil,
        s.failures,
        s.lastError,
        s.stale ? 1 : 0,
      );
  }
  async markFailure<T>(kind: string, key: string, error: string) {
    this.sqlite
      .prepare(
        "update service_snapshots set failures = failures + 1, last_error = ?, stale = 1 where kind = ? and key = ?",
      )
      .run(error.slice(0, 500), kind, key);
    return this.get<T>(kind, key);
  }
}
