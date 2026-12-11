import type { SourceConfig } from "@ada/shared";
import { eq } from "drizzle-orm";
import type { AdaDb } from "../../db";
import { nowIso } from "../../db/util";
import { type RobotsClient, type RobotsPolicy, type SafeFetchOptions, safeFetch } from "../../lib";
import { sources } from "./db-tables";
import { getSource } from "./registry";

export interface TdmResult {
  reserved: boolean;
  checked: boolean;
}

/** `/.well-known/tdmrep.json` (W3C TDMRep). 404 = no reservation; unreachable = unknown (not reserved). */
export async function checkTdm(
  origin: string,
  path: string,
  fetcher: typeof safeFetch = safeFetch,
  opts: SafeFetchOptions = {},
): Promise<TdmResult> {
  try {
    const r = await fetcher(`${origin}/.well-known/tdmrep.json`, {
      timeoutMs: 8000,
      maxBytes: 128 * 1024,
      headers: { accept: "application/json" },
      ...opts,
    });
    if (!r.ok) return { reserved: false, checked: r.status === 404 || r.status === 410 };
    const arr = JSON.parse(r.text()) as unknown;
    if (!Array.isArray(arr)) return { reserved: false, checked: true };
    for (const rule of arr) {
      if (typeof rule !== "object" || !rule) continue;
      const loc = String((rule as Record<string, unknown>).location ?? "");
      const res = Number((rule as Record<string, unknown>)["tdm-reservation"]);
      const re = new RegExp(`^${loc.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}`);
      if (res === 1 && (loc === "/*" || re.test(path))) return { reserved: true, checked: true };
    }
    return { reserved: false, checked: true };
  } catch {
    return { reserved: false, checked: false };
  }
}

/** Fold per-feed robots results into the license fields the policy gates read. */
export function mergeRobotsIntoLicense(
  lic: SourceConfig["license"],
  results: RobotsPolicy[],
  tdmReserved: boolean,
  now: number,
): SourceConfig["license"] {
  const allAllowed = results.length > 0 && results.every((r) => r.allowed);
  const sig = (k: "aiTrain" | "aiInput" | "search") => {
    const vals = results.map((r) => r[k]);
    if (vals.includes(false)) return false;
    if (vals.includes(true)) return true;
    return lic.contentSignal[k]; // keep curated value when robots say nothing
  };
  const delays = results.map((r) => r.crawlDelay).filter((d): d is number => d !== null);
  const snippet = results.map((r) => r.maxSnippet).filter((d): d is number => d !== null);
  return {
    ...lic,
    robotsAllowsFeeds: allAllowed,
    robotsCheckedAt: nowIso(now).slice(0, 10),
    contentSignal: {
      aiTrain: lic.contentSignal.aiTrain === false ? false : sig("aiTrain"),
      aiInput: lic.contentSignal.aiInput === false ? false : sig("aiInput"),
      search: sig("search"),
    },
    tdmReservation: tdmReserved || results.some((r) => r.noai) || lic.tdmReservation,
    noSnippet: lic.noSnippet || results.some((r) => r.nosnippet),
    maxSnippet: snippet.length
      ? Math.min(...snippet, ...(lic.maxSnippet !== null ? [lic.maxSnippet] : []))
      : lic.maxSnippet,
    crawlDelaySec: delays.length ? Math.min(120, Math.max(...delays)) : lic.crawlDelaySec,
  };
}

/**
 * Re-reads robots.txt / Content-Signal / TDM for a source's feeds and persists the result.
 * Signals only ever tighten what the catalog says about AI use (a restriction is never lifted by this).
 */
export async function refreshSourcePolicy(
  db: AdaDb,
  sourceId: string,
  robots: RobotsClient,
  opts: { fetcher?: typeof safeFetch; fetchOptions?: SafeFetchOptions; now?: number } = {},
): Promise<{ policy: RobotsPolicy[]; tdm: TdmResult; license: SourceConfig["license"] } | null> {
  const rec = getSource(db, sourceId);
  if (!rec) return null;
  const now = opts.now ?? Date.now();
  const urls = rec.feeds.filter((f) => f.enabled).map((f) => f.config.html?.listUrl ?? f.url);
  const results: RobotsPolicy[] = [];
  for (const u of urls.slice(0, 6)) results.push(await robots.policy(u));
  const first = new URL(urls[0] ?? rec.config.homepage);
  const tdm = await checkTdm(first.origin, first.pathname, opts.fetcher, opts.fetchOptions);
  const license = mergeRobotsIntoLicense(rec.config.license, results, tdm.reserved, now);
  const cfg = { ...rec.config, license };
  db.db
    .update(sources)
    .set({ config: cfg, robotsCheckedAt: license.robotsCheckedAt, updatedAt: nowIso(now) })
    .where(eq(sources.id, sourceId))
    .run();
  return { policy: results, tdm, license };
}
