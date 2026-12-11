import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { FeedConfig, SourceConfig } from "@ada/shared";
import { HostLimiter, RobotsClient, type RobotsPolicy } from "../../../lib";
import { getAdapter } from "../adapters";
import { FeedFetchError } from "../adapters/common";
import { imagesFromHtml } from "../normalize/image";
import { checkTdm, mergeRobotsIntoLicense } from "../policy";
import { loadSourceFiles } from "../registry";
import { DEFAULT_SOURCES_DIR } from "../service";
import type { RawItem } from "../types";

/**
 * `pnpm sources:check [--all] [--only a,b] [--json out.json] [--concurrency N]`
 * Polite, read-only health probe of every catalog feed (1 request/second per host, conditional GET not used so the
 * numbers are real). Prints a table: status, items, newest age, items/day, image/summary/author share, latency.
 * Nothing is written to any database.
 */

export interface FeedHealthRow {
  sourceId: string;
  region: string;
  kind: string;
  enabled: boolean;
  feedUrl: string;
  type: FeedConfig["type"];
  ok: boolean;
  httpStatus: number | null;
  items: number;
  newestAt: string | null;
  newestAgeH: number | null;
  perDay: number | null;
  imageShare: number;
  summaryShare: number;
  authorShare: number;
  robotsAllowed: boolean | null;
  /** Full robots/Content-Signal reading (kept out of the printed table). */
  robots?: RobotsPolicy | null;
  ms: number;
  error: string | null;
}

export function summarizeItems(items: RawItem[], now: number) {
  const times = items.map((i) => i.publishedAt).filter((t): t is number => t !== null && t <= now + 3600_000);
  const newest = times.length ? Math.max(...times) : null;
  const oldest = times.length ? Math.min(...times) : null;
  let perDay: number | null = null;
  if (newest !== null && oldest !== null && times.length >= 3) {
    const week = times.filter((t) => now - t <= 7 * 86_400_000).length;
    if (now - oldest > 7 * 86_400_000) perDay = Math.round((week / 7) * 10) / 10;
    else {
      const spanDays = Math.max((newest - oldest) / 86_400_000, 1 / 24);
      perDay = Math.round(((times.length - 1) / spanDays) * 10) / 10;
    }
  }
  const share = (n: number) => (items.length ? Math.round((n / items.length) * 100) / 100 : 0);
  return {
    newest,
    perDay,
    imageShare: share(
      items.filter(
        (i) =>
          i.images.length > 0 ||
          imagesFromHtml(i.descriptionHtml).length > 0 ||
          imagesFromHtml(i.contentHtml).length > 0,
      ).length,
    ),
    summaryShare: share(
      items.filter((i) => (i.descriptionHtml ?? "").replace(/<[^>]*>/g, "").trim().length > 40).length,
    ),
    authorShare: share(items.filter((i) => !!i.author).length),
  };
}

export async function checkFeed(
  source: SourceConfig,
  feed: FeedConfig,
  limiter: HostLimiter,
  robots: RobotsClient,
  now = Date.now(),
): Promise<FeedHealthRow> {
  const t0 = Date.now();
  const row: FeedHealthRow = {
    sourceId: source.id,
    region: source.region,
    kind: source.kind,
    enabled: source.enabled && feed.enabled,
    feedUrl: feed.url,
    type: feed.type,
    ok: false,
    httpStatus: null,
    items: 0,
    newestAt: null,
    newestAgeH: null,
    perDay: null,
    imageShare: 0,
    summaryShare: 0,
    authorShare: 0,
    robotsAllowed: null,
    ms: 0,
    error: null,
  };
  try {
    const out = await getAdapter(feed.type).fetchItems(feed, { source, now: () => now, state: {}, limiter });
    row.httpStatus = out.httpStatus;
    row.items = out.items.length;
    const s = summarizeItems(out.items, now);
    if (s.newest) {
      row.newestAt = new Date(s.newest).toISOString();
      row.newestAgeH = Math.round(((now - s.newest) / 3600_000) * 10) / 10;
    }
    row.perDay = s.perDay;
    row.imageShare = s.imageShare;
    row.summaryShare = s.summaryShare;
    row.authorShare = s.authorShare;
    row.ok = out.items.length > 0 && !out.challenged;
    if (out.challenged) row.error = "bot challenge";
    else if (!out.items.length) row.error = "0 items parsed";
  } catch (e) {
    row.error = e instanceof Error ? e.message.slice(0, 120) : String(e);
    if (e instanceof FeedFetchError) row.httpStatus = e.httpStatus;
  }
  try {
    const target = feed.type === "html" ? (feed.html?.listUrl ?? feed.url) : feed.url;
    const pol = await robots.policy(target);
    row.robotsAllowed = pol.allowed;
    row.robots = pol;
  } catch {
    row.robotsAllowed = null;
  }
  row.ms = Date.now() - t0;
  return row;
}

export function formatHealthTable(rows: FeedHealthRow[]): string {
  const head = [
    "source",
    "type",
    "en",
    "http",
    "items",
    "newest_h",
    "/day",
    "img",
    "sum",
    "aut",
    "robots",
    "ms",
    "error",
  ];
  const lines = [head.join("\t")];
  for (const r of rows) {
    lines.push(
      [
        r.sourceId,
        r.type,
        r.enabled ? "Y" : "n",
        r.httpStatus ?? "-",
        r.items,
        r.newestAgeH ?? "-",
        r.perDay ?? "-",
        r.imageShare,
        r.summaryShare,
        r.authorShare,
        r.robotsAllowed === null ? "?" : r.robotsAllowed ? "ok" : "NO",
        r.ms,
        r.error ?? "",
      ].join("\t"),
    );
  }
  return lines.join("\n");
}

const todayIso = () => new Date().toISOString().slice(0, 10);

/**
 * Writes what the probe measured back into the catalog JSON (never user.json, never `enabled`):
 * verified.{at,httpStatus,items,newestItemAt}, a one-line `[check ...]` note, and the robots/Content-Signal/TDM
 * fields of `license` (signals only ever tighten, see mergeRobotsIntoLicense).
 */
export async function writeVerification(
  dir: string,
  rows: FeedHealthRow[],
  sources: SourceConfig[],
): Promise<number> {
  const byId = new Map<string, FeedHealthRow[]>();
  for (const r of rows) byId.set(r.sourceId, [...(byId.get(r.sourceId) ?? []), r]);
  const cfgById = new Map(sources.map((s) => [s.id, s]));
  let updated = 0;
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "user.json")) {
    const path = join(dir, name);
    const arr = JSON.parse(readFileSync(path, "utf8")) as Array<Record<string, any>>;
    let dirty = false;
    for (const raw of arr) {
      const rs = byId.get(raw.id);
      const cfg = cfgById.get(raw.id);
      if (!rs || !cfg) continue;
      const okRows = rs.filter((r) => r.ok);
      const best = [...rs].sort((a, b) => b.items - a.items)[0] as FeedHealthRow;
      const newest =
        okRows
          .map((r) => r.newestAt)
          .filter(Boolean)
          .sort()
          .pop() ?? null;
      const day = (k: "perDay") => okRows.reduce((a, r) => a + (r[k] ?? 0), 0);
      const avg = (k: "imageShare" | "summaryShare") =>
        okRows.length ? Math.round((okRows.reduce((a, r) => a + r[k], 0) / okRows.length) * 100) : 0;
      const prevNotes = String(raw.verified?.notes ?? "")
        .replace(/\s*\[check [^\]]*\][^\n]*$/s, "")
        .trim();
      const note = `[check ${todayIso()}] ${okRows.length}/${rs.length} feeds ok; ~${Math.round(day("perDay") * 10) / 10} items/day (sum over feeds, overlap possible); images ${avg("imageShare")}%; excerpts ${avg("summaryShare")}%${rs.some((r) => r.error) ? `; errors: ${[...new Set(rs.filter((r) => r.error).map((r) => r.error))].join(" | ").slice(0, 160)}` : ""}`;
      raw.verified = {
        ...(raw.verified ?? {}),
        at: todayIso(),
        httpStatus: best.httpStatus,
        items: okRows.length ? Math.max(...okRows.map((r) => r.items)) : 0,
        newestItemAt: newest,
        notes: `${prevNotes}${prevNotes ? " " : ""}${note}`,
      };
      const pols = rs.map((r) => r.robots).filter((p): p is RobotsPolicy => !!p);
      if (pols.length) {
        const first = new URL(cfg.feeds[0]?.html?.listUrl ?? cfg.feeds[0]?.url ?? cfg.homepage);
        const tdm = await checkTdm(first.origin, first.pathname);
        const lic = mergeRobotsIntoLicense(cfg.license, pols, tdm.reserved, Date.now());
        raw.license = {
          ...(raw.license ?? {}),
          robotsAllowsFeeds: lic.robotsAllowsFeeds,
          robotsCheckedAt: lic.robotsCheckedAt,
          contentSignal: lic.contentSignal,
          tdmReservation: lic.tdmReservation,
          noSnippet: lic.noSnippet,
          maxSnippet: lic.maxSnippet,
          crawlDelaySec: lic.crawlDelaySec,
        };
      }
      dirty = true;
      updated++;
    }
    if (dirty) writeFileSync(path, `${JSON.stringify(arr, null, 2)}\n`);
  }
  return updated;
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (n: string) => args.includes(`--${n}`);
  const val = (n: string) => {
    const i = args.indexOf(`--${n}`);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const all = flag("all");
  const only = val("only")?.split(",");
  const conc = Math.max(1, Number(val("concurrency") ?? 8));
  const { sources, errors } = loadSourceFiles(DEFAULT_SOURCES_DIR);
  if (errors.length) console.warn(`invalid entries: ${errors.length}\n${errors.join("\n")}`);
  const jobs: Array<[SourceConfig, FeedConfig]> = [];
  for (const s of sources) {
    if (only && !only.includes(s.id)) continue;
    if (!all && !s.enabled) continue;
    for (const f of s.feeds) if (all || f.enabled) jobs.push([s, f]);
  }
  const limiter = new HostLimiter({ ratePerSec: 1, burst: 1 });
  const robots = new RobotsClient();
  const rows: FeedHealthRow[] = [];
  let next = 0;
  const worker = async () => {
    for (;;) {
      const j = jobs[next++];
      if (!j) return;
      rows.push(await checkFeed(j[0], j[1], limiter, robots));
    }
  };
  await Promise.all(Array.from({ length: conc }, worker));
  rows.sort((a, b) => a.sourceId.localeCompare(b.sourceId));
  console.log(formatHealthTable(rows));
  const bad = rows.filter((r) => !r.ok || (r.newestAgeH ?? 0) > 72 || r.robotsAllowed === false);
  console.log(
    `\nfeeds=${rows.length} ok=${rows.filter((r) => r.ok).length} failing=${rows.filter((r) => !r.ok).length} stale(>72h)=${rows.filter((r) => r.ok && (r.newestAgeH ?? 0) > 72).length} robots-disallowed=${rows.filter((r) => r.robotsAllowed === false).length}`,
  );
  if (bad.length) console.log(`needs attention: ${[...new Set(bad.map((r) => r.sourceId))].join(", ")}`);
  const out = val("json");
  if (out)
    writeFileSync(
      out,
      `${JSON.stringify(
        rows.map(({ robots: _r, ...r }) => r),
        null,
        1,
      )}\n`,
    );
  if (flag("write")) {
    const n = await writeVerification(DEFAULT_SOURCES_DIR, rows, sources);
    console.log(`--write: updated verified/license blocks of ${n} sources (enabled flags untouched)`);
  }
}

const isMain = process.argv[1]?.endsWith("sources-check.ts");
if (isMain) {
  main().then(
    () => process.exit(0),
    (e) => {
      console.error(e);
      process.exit(1);
    },
  );
}
