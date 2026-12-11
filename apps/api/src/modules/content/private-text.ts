import { effectiveSourcePolicy, type SourceConfig } from "@ada/shared";
import { LruCache } from "../../lib/cache";
import { RobotsClient } from "../../lib/robots";
import { safeFetch } from "../../lib/ssrf-safe-fetch";
import { extractArticleText } from "./extract";
import type { Deps } from "./types";

/** Short-lived, process-local cache (never a public table): at most 24 h, default 6 h. */
const TTL_MS = 6 * 3_600_000;
const cache = new LruCache<string, string | null>({ max: 300, ttlMs: TTL_MS });
let sharedRobots: RobotsClient | null = null;

export interface PrivateTextOptions {
  fetcher?: typeof safeFetch;
  robots?: Pick<RobotsClient, "isAllowed">;
}

export function clearPrivateTextCache(): void {
  cache.clear();
}

/**
 * Article text as private model input (BRIEF section 5; ARCHITECTURE section 7 reconciliation).
 * OFF unless `effectiveSourcePolicy.articleTextForAI`; honors robots; SSRF-safe; never persisted.
 */
export async function fetchPrivateText(
  deps: Deps,
  articleId: string,
  opts: PrivateTextOptions = {},
): Promise<string | null> {
  const row = deps.db.sqlite
    .prepare(
      `SELECT a.url AS url, a.state AS state, s.config AS config, s.status AS status
       FROM articles a JOIN sources s ON s.id = a.source_id WHERE a.id = ?`,
    )
    .get(articleId) as { url: string; state: string; config: string; status: string } | undefined;
  if (row?.state !== "visible" || row.status !== "active") return null;
  let cfg: SourceConfig;
  try {
    cfg = JSON.parse(row.config) as SourceConfig;
  } catch {
    return null;
  }
  const policy = effectiveSourcePolicy(cfg);
  if (!policy.articleTextForAI || !policy.fetchAllowed) return null;

  const hit = cache.get(articleId);
  if (hit !== undefined) return hit;

  if (!opts.robots && !sharedRobots) sharedRobots = new RobotsClient();
  const robots = opts.robots ?? (sharedRobots as RobotsClient);
  let text: string | null = null;
  try {
    if (await robots.isAllowed(row.url)) {
      const fetcher = opts.fetcher ?? safeFetch;
      const res = await fetcher(row.url, {
        timeoutMs: 10_000,
        maxBytes: 1024 * 1024,
        allowedContentTypes: ["text/html", "application/xhtml+xml"],
      });
      if (res.ok) text = extractArticleText(res.text()) || null;
    }
  } catch (err) {
    deps.log.warn({ err, articleId }, "private text fetch failed");
  }
  cache.set(articleId, text);
  return text;
}
