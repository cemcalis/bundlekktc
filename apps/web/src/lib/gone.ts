import { isCategorySlug, parseSlugId } from "@ada/shared";
import { stripLocale } from "@/i18n/locales";

/**
 * HTTP 410 support. A Next page cannot choose its status, so `proxy.ts` asks the API (HEAD, cheap,
 * cached for a few minutes) whether an article/story URL is gone and rewrites with status 410; the
 * page itself then renders the designed "Bu içerik kaldırıldı" body.
 */
export type GoneTarget = { kind: "stories" | "articles"; shortId: string };

/** Detail-page pathnames only: `/haber/{slug}-{id}` and `/{category}/{slug}-{id}` (locale prefix allowed). */
export function goneTarget(pathname: string): GoneTarget | null {
  const parts = stripLocale(pathname).split("/").filter(Boolean);
  if (parts.length !== 2) return null;
  const [head, last] = parts as [string, string];
  const kind = head === "haber" ? "stories" : isCategorySlug(head) ? "articles" : null;
  if (!kind) return null;
  const parsed = parseSlugId(decodeURIComponent(last));
  return parsed ? { kind, shortId: parsed.shortId } : null;
}

const memo = new Map<string, { gone: boolean; until: number }>();
const MAX_ENTRIES = 5000;

export async function isGone(t: GoneTarget, apiOrigin: string, now = Date.now()): Promise<boolean> {
  const key = `${t.kind}:${t.shortId}`;
  const hit = memo.get(key);
  if (hit && hit.until > now) return hit.gone;
  let gone = false;
  try {
    const res = await fetch(`${apiOrigin}/v1/${t.kind}/${t.shortId}`, {
      method: "HEAD",
      signal: AbortSignal.timeout(1500),
    });
    gone = res.status === 410;
  } catch {
    return false; // API trouble must never turn a live page into a 410
  }
  if (memo.size >= MAX_ENTRIES) memo.clear();
  memo.set(key, { gone, until: now + (gone ? 60_000 : 300_000) });
  return gone;
}
