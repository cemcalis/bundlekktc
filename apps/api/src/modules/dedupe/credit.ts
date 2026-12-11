import { foldTr } from "@ada/shared";

/**
 * Wire / agency credit detection. Portals repost agency copy (TAK, AA, IHA, DHA, ANKA, Reuters ...) with their own
 * headline; the credit in the author field or in a "(AA)" / "TAK -" prefix tells us two articles share ONE source text.
 * Returns a canonical agency id or null.
 */
const AGENCIES: [string, RegExp][] = [
  ["tak", /(^|[^a-z])tak([^a-z]|$)|turk ajansi kibris/],
  ["aa", /(^|[^a-z])aa([^a-z]|$)|anadolu ajansi/],
  ["iha", /(^|[^a-z])iha([^a-z]|$)|ihlas haber ajansi/],
  ["dha", /(^|[^a-z])dha([^a-z]|$)|demiroren haber ajansi/],
  ["anka", /(^|[^a-z])anka([^a-z]|$)/],
  ["reuters", /reuters/],
  ["ap", /(^|[^a-z])ap([^a-z]|$)|associated press/],
  ["afp", /(^|[^a-z])afp([^a-z]|$)/],
  ["kibris-pio", /basin yayin ve enformasyon|(^|[^a-z])pio([^a-z]|$)/],
];

export function creditOf(author: string | null | undefined, excerpt = "", title = ""): string | null {
  const a = foldTr(author ?? "");
  if (a) for (const [id, re] of AGENCIES) if (re.test(a)) return id;
  const lead = foldTr(`${title} ${excerpt}`.slice(0, 80));
  const m = /^\W*[([]?\s*(tak|aa|iha|dha|anka|afp|ap|reuters)\s*[)\]\-:–—]/.exec(lead);
  if (m?.[1]) return m[1];
  // "LEFKOŞA (TAK) - ...": credit after a dateline
  const d = /^[a-z0-9\s,/.-]{2,40}?\(\s*(tak|aa|iha|dha|anka|afp|ap|reuters)\s*\)/.exec(
    foldTr(excerpt.slice(0, 80)),
  );
  return d?.[1] ?? null;
}
