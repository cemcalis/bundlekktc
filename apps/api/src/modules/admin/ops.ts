import { statSync } from "node:fs";
import { allSchedulerStatus } from "../../lib/scheduler";
import type { IngestService } from "../ingest/service";
import { electionStatus } from "./settings";
import type { AdminDeps } from "./types";

/** Scheduler status providers: any module may register its Scheduler.status() here (shown on the board). */
export interface JobStatusLike {
  name: string;
  schedule: string;
  running: boolean;
  nextRunAt: number | null;
  lastRun: { at: number; ok: boolean; durationMs: number; error?: string } | null;
  runs: number;
  failures: number;
}
const providers = new Map<string, () => JobStatusLike[]>();
// Every started Scheduler is listed automatically (owner = job-name prefix); explicit registrations win by owner name.
providers.set("*", () => allSchedulerStatus());
export function registerJobStatus(owner: string, fn: () => JobStatusLike[]): void {
  providers.set(owner, fn);
}

const TABLES = [
  "sources",
  "articles",
  "stories",
  "story_articles",
  "ai_outputs",
  "digests",
  "social_posts",
  "short_links",
  "link_clicks",
  "devices",
  "push_tokens",
  "notification_log",
  "takedowns",
  "corrections",
  "reports",
  "moderation_log",
  "sponsors",
  "analytics_events_raw",
  "analytics_daily",
  "service_snapshots",
  "ingest_runs",
] as const;

const safe = <T>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

function groupCount(deps: AdminDeps, table: string, col: string): Record<string, number> {
  return safe(() => {
    const rows = deps.db.sqlite
      .prepare(`SELECT ${col} AS k, COUNT(*) AS n FROM ${table} GROUP BY ${col}`)
      .all() as {
      k: string;
      n: number;
    }[];
    return Object.fromEntries(rows.map((r) => [r.k, r.n]));
  }, {});
}

const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString());

export function healthBoard(deps: AdminDeps, ingest: IngestService) {
  const sqlite = deps.db.sqlite;
  const now = new Date(deps.clock.now());
  const day = now.toISOString().slice(0, 10);

  // ---- ingest health per source
  const reports = ingest.health();
  const lastRun = new Map<string, { status: string; at: string; error: string | null; items_new: number }>();
  for (const r of safe(
    () =>
      sqlite
        .prepare(
          `SELECT source_id, status, started_at AS at, error, items_new FROM ingest_runs r
           WHERE started_at = (SELECT MAX(started_at) FROM ingest_runs WHERE source_id = r.source_id)`,
        )
        .all() as {
        source_id: string;
        status: string;
        at: string;
        error: string | null;
        items_new: number;
      }[],
    [],
  )) {
    lastRun.set(r.source_id, r);
  }
  const perSource = reports.map((h) => {
    const lr = lastRun.get(h.sourceId);
    return {
      sourceId: h.sourceId,
      name: h.name,
      enabled: h.enabled,
      status: h.status,
      consecutiveFailures: h.consecutiveFailures,
      lastSuccessAt: h.lastSuccessAt,
      lastItemAt: h.lastItemAt,
      lastError: h.lastError,
      stale: h.stale,
      suggestDisable: h.suggestDisable,
      reasons: h.reasons,
      lastRun: lr ? { status: lr.status, at: lr.at, error: lr.error, itemsNew: lr.items_new } : null,
    };
  });
  const enabled = perSource.filter((s) => s.enabled);

  // ---- AI usage vs budget
  const usage = safe(
    () =>
      sqlite
        .prepare(
          "SELECT COALESCE(SUM(calls),0) AS calls, COALESCE(SUM(tokens_in),0) AS tin, COALESCE(SUM(tokens_out),0) AS tout, COALESCE(SUM(cost_usd),0) AS cost FROM ai_usage_daily WHERE day = ?",
        )
        .get(day) as { calls: number; tin: number; tout: number; cost: number },
    { calls: 0, tin: 0, tout: 0, cost: 0 },
  );
  const budget = deps.config.ADA_AI_DAILY_BUDGET_USD;

  // ---- services snapshots
  const snaps = safe(
    () =>
      sqlite
        .prepare(
          "SELECT kind, key, source, fetched_at, valid_until, failures, last_error, stale FROM service_snapshots ORDER BY kind, key",
        )
        .all() as Record<string, unknown>[],
    [],
  );
  const services = snaps.map((s) => ({
    kind: s.kind as string,
    key: s.key as string,
    source: s.source as string,
    fetchedAt: s.fetched_at as string,
    validUntil: s.valid_until as string,
    failures: s.failures as number,
    lastError: (s.last_error as string | null) ?? null,
    stale: !!s.stale,
  }));

  // ---- db
  const pageCount = safe(() => (sqlite.pragma("page_count", { simple: true }) as number) ?? 0, 0);
  const pageSize = safe(() => (sqlite.pragma("page_size", { simple: true }) as number) ?? 0, 0);
  const file = deps.config.ADA_DB_PATH;
  const fileBytes = file && file !== ":memory:" ? safe(() => statSync(file).size, null) : null;
  const tableCounts: Record<string, number> = {};
  for (const t of TABLES) {
    tableCounts[t] = safe(
      () => (sqlite.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n,
      -1,
    );
  }

  // ---- derived "jobs" (last observed activity) + registered scheduler jobs
  const last = (sql: string) =>
    safe(() => (sqlite.prepare(sql).get() as { t: string | null } | undefined)?.t ?? null, null);
  const activity = [
    { name: "ingest", lastAt: last("SELECT MAX(started_at) AS t FROM ingest_runs") },
    { name: "digest", lastAt: last("SELECT MAX(created_at) AS t FROM digests") },
    { name: "social", lastAt: last("SELECT MAX(created_at) AS t FROM social_posts") },
    { name: "analytics.rollup", lastAt: last("SELECT MAX(day) AS t FROM analytics_daily") },
    { name: "rank", lastAt: last("SELECT MAX(updated_at) AS t FROM stories") },
  ];
  const jobs = [...providers.entries()].flatMap(([owner0, fn]) =>
    safe(
      () =>
        fn().map((j) => ({
          owner: owner0 === "*" ? (j.name.split(/[.:-]/)[0] ?? j.name) : owner0,
          name: j.name,
          schedule: j.schedule,
          running: j.running,
          nextRunAt: iso(j.nextRunAt),
          lastRunAt: iso(j.lastRun?.at ?? null),
          lastOk: j.lastRun?.ok ?? null,
          lastError: j.lastRun?.error ?? null,
          runs: j.runs,
          failures: j.failures,
        })),
      [],
    ),
  );

  const takedowns = groupCount(deps, "takedowns", "status");
  const openTakedowns = Object.entries(takedowns)
    .filter(([k]) => !["decided", "rejected"].includes(k))
    .reduce((a, [, n]) => a + n, 0);
  const overdue = safe(
    () =>
      (
        sqlite
          .prepare(
            "SELECT COUNT(*) AS n FROM takedowns WHERE status IN ('received','acknowledged') AND interim_due_at < ?",
          )
          .get(now.toISOString()) as { n: number }
      ).n,
    0,
  );

  const e = electionStatus(deps);
  return {
    generatedAt: now.toISOString(),
    election: { enabled: e.enabled, env: e.env, setting: e.setting, banner: e.banner },
    ingest: {
      sources: perSource.length,
      enabled: enabled.length,
      failing: enabled.filter((s) => s.consecutiveFailures > 0).length,
      stale: enabled.filter((s) => s.stale).length,
      suggestDisable: enabled.filter((s) => s.suggestDisable).length,
      perSource,
    },
    ai: {
      day,
      calls: usage.calls,
      tokensIn: usage.tin,
      tokensOut: usage.tout,
      costUsd: Number(usage.cost.toFixed(4)),
      budgetUsd: budget,
      budgetUsedPct: budget > 0 ? Number(((usage.cost / budget) * 100).toFixed(1)) : 0,
      hasApiKey: !!deps.config.ANTHROPIC_API_KEY,
    },
    services: {
      snapshots: services,
      failing: services.filter((s) => s.failures > 0).length,
      stale: services.filter((s) => s.stale).length,
    },
    db: {
      path: file === ":memory:" ? ":memory:" : "file",
      sizeBytes: fileBytes ?? pageCount * pageSize,
      tableCounts,
    },
    queues: {
      social: groupCount(deps, "social_posts", "state"),
      digests: groupCount(deps, "digests", "state"),
      takedowns,
      openTakedowns,
      takedownsOverdue: overdue,
      reportsUnhandled: safe(
        () =>
          (sqlite.prepare("SELECT COUNT(*) AS n FROM reports WHERE handled = 0").get() as { n: number }).n,
        0,
      ),
    },
    activity,
    jobs,
  };
}
