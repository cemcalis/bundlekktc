import { createHash, randomBytes } from "node:crypto";
import { foldTr } from "@ada/shared";
import { ulid } from "ulid";

/** ULID primary key (sortable). */
export const newId = (seedTime?: number): string => ulid(seedTime);

const B36 = "0123456789abcdefghijklmnopqrstuvwxyz";
/** 8-char [0-9a-z] id used as the URL suffix of article/story pages (contract ShortIdSchema). */
export function newShortId(): string {
  const bytes = randomBytes(8);
  let out = "";
  for (const b of bytes) out += B36[b % 36];
  return out;
}

/** UTC ISO-8601 with milliseconds and `Z`: the only timestamp format stored. */
export const nowIso = (d: Date | number = Date.now()): string => new Date(d).toISOString();

export const sha256Hex = (s: string): string => createHash("sha256").update(s).digest("hex");

/** Folded copies for the FTS-backed columns. Always use these when writing articles/stories. */
export function foldArticleColumns(a: { title: string; excerpt?: string | null }) {
  return { titleFold: foldTr(a.title), excerptFold: foldTr(a.excerpt ?? "") };
}
