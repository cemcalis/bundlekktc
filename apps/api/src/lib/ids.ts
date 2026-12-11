import { randomBytes } from "node:crypto";
import { monotonicFactory } from "ulid";

const mono = monotonicFactory();
/** Monotonic ULID (sortable, 26 chars). */
export function ulid(seedTime?: number): string {
  return mono(seedTime);
}
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Short URL-safe random id (base62), default 10 chars. */
export function shortId(len = 10): string {
  const out: string[] = [];
  while (out.length < len) {
    for (const b of randomBytes(len * 2)) {
      if (b < 248 && out.length < len) out.push(ALPHABET[b % 62] as string);
    }
  }
  return out.join("");
}
/** Monotonic short id: base36 millisecond time + counter + random tail; sorts by creation. */
let lastT = 0;
let ctr = 0;
export function monotonicShortId(now = Date.now()): string {
  if (now <= lastT) {
    now = lastT;
    ctr++;
  } else {
    lastT = now;
    ctr = 0;
  }
  return now.toString(36).padStart(9, "0") + ctr.toString(36).padStart(2, "0") + shortId(3).toLowerCase();
}
