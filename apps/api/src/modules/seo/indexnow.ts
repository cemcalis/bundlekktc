import type { ModuleDeps } from "../images/deps";
import { type RefreshTouched, refreshIndexability, sweepIndexability } from "./policy";
import { earlierIso, laterIso } from "./text";

export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const INDEXNOW_MAX_URLS = 10_000;
const KEY_RE = /^[A-Za-z0-9-]{8,128}$/;
const STATE_KEY = "seo.indexnow.state";

export interface IndexNowResult {
  mode: "sent" | "dry-run" | "skipped";
  submitted: number;
  status?: number;
}
export type IndexNowTransport = (
  endpoint: string,
  body: { host: string; key: string; keyLocation: string; urlList: string[] },
) => Promise<{ status: number }>;

const defaultTransport: IndexNowTransport = async (endpoint, body) => {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  await res.arrayBuffer().catch(() => undefined);
  return { status: res.status };
};

export const isValidIndexNowKey = (k: string | undefined): k is string => !!k && KEY_RE.test(k);

/**
 * Submit URLs (new, updated or removed) to IndexNow (Bing, Yandex, Naver, Seznam, ...). Without
 * `ADA_INDEXNOW_KEY` it is a dry run that only logs. URLs must live on our public host; at most
 * 10,000 per request. 200/202 are success; 4xx/5xx raise so the caller keeps its marker.
 */
export async function pingIndexNow(
  deps: Pick<ModuleDeps, "config" | "log">,
  urls: string[],
  opts: { transport?: IndexNowTransport } = {},
): Promise<IndexNowResult> {
  const base = new URL(deps.config.ADA_PUBLIC_URL);
  const list = [
    ...new Set(
      urls.filter((u) => {
        try {
          const p = new URL(u);
          return p.host === base.host && /^https?:$/.test(p.protocol);
        } catch {
          return false;
        }
      }),
    ),
  ];
  if (list.length === 0) return { mode: "skipped", submitted: 0 };
  const key = deps.config.ADA_INDEXNOW_KEY;
  if (!isValidIndexNowKey(key)) {
    deps.log.info(
      { count: list.length, sample: list.slice(0, 3) },
      "indexnow dry-run (ADA_INDEXNOW_KEY unset)",
    );
    return { mode: "dry-run", submitted: list.length };
  }
  const transport = opts.transport ?? defaultTransport;
  let status = 0;
  for (let i = 0; i < list.length; i += INDEXNOW_MAX_URLS) {
    const res = await transport(INDEXNOW_ENDPOINT, {
      host: base.host,
      key,
      keyLocation: `${base.origin}/${key}.txt`,
      urlList: list.slice(i, i + INDEXNOW_MAX_URLS),
    });
    status = res.status;
    if (res.status !== 200 && res.status !== 202) throw new Error(`IndexNow responded ${res.status}`);
  }
  return { mode: "sent", submitted: list.length, status };
}

// ---------- scheduler job ----------
interface MarkerState {
  cursor: string;
  lastRunAt: string | null;
  lastSubmitted: number;
  /** announce-worthy URLs whose ping failed; retried first on the next run */
  pending: string[];
}
export function readMarker(deps: Pick<ModuleDeps, "db">): MarkerState {
  const row = deps.db.sqlite.prepare("SELECT value FROM settings WHERE key = ?").get(STATE_KEY) as
    | { value: string }
    | undefined;
  if (row) {
    try {
      const p = JSON.parse(row.value) as Partial<MarkerState>;
      return {
        cursor: p.cursor ?? "1970-01-01T00:00:00.000Z",
        lastRunAt: p.lastRunAt ?? null,
        lastSubmitted: p.lastSubmitted ?? 0,
        pending: p.pending ?? [],
      };
    } catch {
      /* fall through */
    }
  }
  return { cursor: "1970-01-01T00:00:00.000Z", lastRunAt: null, lastSubmitted: 0, pending: [] };
}
function writeMarker(deps: Pick<ModuleDeps, "db">, s: MarkerState, nowIso: string): void {
  deps.db.sqlite
    .prepare(
      "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    )
    .run(STATE_KEY, JSON.stringify(s), nowIso);
}

/** URLs worth announcing: newly indexable, newly removed (was indexable), or updated while indexable. */
export function urlsToAnnounce(touched: RefreshTouched[], base: string, cursor: string): string[] {
  const b = base.replace(/\/$/, "");
  const out: string[] = [];
  for (const t of touched) {
    const flippedOn = !t.from && t.to;
    const removed = t.from && !t.to;
    const updated = t.from && t.to && t.updatedAt > cursor;
    if (flippedOn || removed || updated) out.push(`${b}${t.path}`);
  }
  return out;
}

/**
 * One job run: refresh `indexable` for rows changed since the marker (persisted immediately, so
 * sitemaps never depend on IndexNow), ping IndexNow with the announce-worthy URLs plus any that failed
 * earlier, then advance the marker. Idempotent: a re-run without changes sends nothing; a failed ping
 * keeps the URLs in `pending` for the next run instead of losing them.
 */
export async function indexNowBatch(
  deps: ModuleDeps,
  opts: { limit?: number; transport?: IndexNowTransport } = {},
): Promise<{ checked: number; announced: number; mode: IndexNowResult["mode"]; failed: boolean }> {
  const nowIso = new Date(deps.clock.now()).toISOString();
  const marker = readMarker(deps);
  const limit = opts.limit ?? 500;
  const r = refreshIndexability(deps, { sinceIso: marker.cursor, limit });
  const sweep = sweepIndexability(deps, { limit: 300 });
  const base = deps.config.ADA_PUBLIC_URL.replace(/\/$/, "");
  const urls = [
    ...new Set([
      ...marker.pending,
      ...urlsToAnnounce(r.touched, deps.config.ADA_PUBLIC_URL, marker.cursor),
      ...sweep.changes.map((c) => `${base}${c.path}`),
    ]),
  ];
  let mode: IndexNowResult["mode"] = "skipped";
  let failed = false;
  let pending: string[] = [];
  if (urls.length) {
    try {
      const res = await pingIndexNow(deps, urls, opts.transport ? { transport: opts.transport } : {});
      mode = res.mode;
    } catch (e) {
      failed = true;
      pending = urls.slice(-5000);
      deps.log.warn({ err: e, count: urls.length }, "indexnow ping failed; will retry");
    }
  }
  // advance: to the oldest "last seen" among tables that hit the limit, else to the newest seen row
  const last = (k: "article" | "story") => {
    const xs = r.touched.filter((t) => t.kind === k);
    return { n: xs.length, at: xs.at(-1)?.updatedAt };
  };
  const a = last("article");
  const s = last("story");
  const limited = [a, s].filter((x) => x.n >= limit && x.at).map((x) => x.at as string);
  const seen = [a.at, s.at].filter((x): x is string => !!x);
  let cursor = marker.cursor;
  if (limited.length) cursor = limited.reduce(earlierIso);
  else if (seen.length) cursor = seen.reduce(laterIso);
  writeMarker(
    deps,
    {
      cursor,
      lastRunAt: nowIso,
      lastSubmitted: failed ? marker.lastSubmitted : urls.length || marker.lastSubmitted,
      pending,
    },
    nowIso,
  );
  return { checked: r.checked + sweep.checked, announced: failed ? 0 : urls.length, mode, failed };
}

export function indexNowStatus(deps: ModuleDeps) {
  const m = readMarker(deps);
  const pending = deps.db.sqlite
    .prepare(
      "SELECT (SELECT COUNT(*) FROM articles WHERE updated_at > ?) + (SELECT COUNT(*) FROM stories WHERE updated_at > ?) AS n",
    )
    .get(m.cursor, m.cursor) as { n: number };
  return {
    enabled: isValidIndexNowKey(deps.config.ADA_INDEXNOW_KEY),
    lastRunAt: m.lastRunAt,
    lastSubmitted: m.lastSubmitted,
    pending: pending.n + m.pending.length,
  };
}
