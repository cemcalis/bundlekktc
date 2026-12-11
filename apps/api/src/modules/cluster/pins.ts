import type Database from "better-sqlite3";
import { nowIso } from "../../db/util";

/**
 * "Keep these two articles apart" pins, written when an admin splits an article out of a story so the engine never
 * re-merges them. Stored as one JSON array in the `settings` table (`dedupe.apart`), newest last, capped.
 */
const KEY = "dedupe.apart";
const CAP = 4000;

const keyOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export class Pins {
  private set: Set<string>;
  constructor(pairs: string[] = []) {
    this.set = new Set(pairs);
  }
  has(a: string, b: string): boolean {
    return this.set.size > 0 && this.set.has(keyOf(a, b));
  }
  get size() {
    return this.set.size;
  }
  add(a: string, b: string) {
    this.set.add(keyOf(a, b));
  }
  toArray(): string[] {
    return [...this.set];
  }
}

export function loadPins(sqlite: Database.Database): Pins {
  const row = sqlite.prepare("SELECT value FROM settings WHERE key = ?").get(KEY) as
    | { value: string }
    | undefined;
  if (!row) return new Pins();
  try {
    const v = JSON.parse(row.value) as unknown;
    return new Pins(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Pins();
  }
}

export function savePins(sqlite: Database.Database, pins: Pins, now = nowIso()): void {
  const arr = pins.toArray().slice(-CAP);
  sqlite
    .prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .run(KEY, JSON.stringify(arr), now);
}

/** Pin `articleId` apart from every article id in `others`. */
export function pinApart(
  sqlite: Database.Database,
  articleId: string,
  others: string[],
  now = nowIso(),
): void {
  const pins = loadPins(sqlite);
  for (const o of others) if (o !== articleId) pins.add(articleId, o);
  savePins(sqlite, pins, now);
}
