/**
 * Opaque cursors: base64url(JSON). Keyset (t,i) for time-ordered lists, offset (o) as the fallback for score-ordered
 * ones. `k` references a server-side snapshot of the stories already shown in this session (feed/seen.ts), so a page
 * can never repeat an item even when ranks changed between requests; without a (live) snapshot the cursor still pages.
 */
export type Cursor = ({ t: string; i: string } | { o: number }) & { k?: string };

export const encodeCursor = (c: Cursor): string => Buffer.from(JSON.stringify(c)).toString("base64url");

export function decodeCursor(s: string | undefined): Cursor | null {
  if (!s) return null;
  try {
    const v = JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as Record<string, unknown>;
    const k = typeof v.k === "string" && /^[\w-]{4,24}$/.test(v.k) ? { k: v.k } : {};
    if (typeof v.t === "string" && typeof v.i === "string") return { t: v.t, i: v.i, ...k };
    if (typeof v.o === "number" && Number.isInteger(v.o) && v.o >= 0 && v.o < 10_000) return { o: v.o, ...k };
  } catch {
    // fall through
  }
  return null;
}
