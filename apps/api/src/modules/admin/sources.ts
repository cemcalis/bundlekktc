import { join } from "node:path";
import { type FeedConfig, type SourceConfig, SourceConfigSchema, slugifyTr } from "@ada/shared";
import { ZodError } from "zod";
import { errors } from "../../lib/errors";
import {
  autodiscoverFeeds,
  type DiscoverOptions,
  type IntakeResult,
  type ValidationReport,
  validateFeedCandidate,
  writeUserSources,
} from "../ingest/intake";
import type { SourceOverrides, SourceRecord } from "../ingest/registry";
import { DEFAULT_SOURCES_DIR, type IngestService } from "../ingest/service";
import { logModeration } from "./settings";
import type { AdminDeps } from "./types";

export const OWNER_NOTE = "owner-supplied; owner accepts responsibility";

/** Publisher reservations that no switch, default or bulk action may override (BRIEF 16, CONTENT-POLICY 2/5). */
export function aiHardBlockers(cfg: SourceConfig, status: string): string[] {
  const out: string[] = [];
  if (status === "taken_down") out.push("takedown");
  if (cfg.license.tdmReservation) out.push("tdm_reservation");
  if (cfg.license.contentSignal.aiTrain === false) out.push("ai_train_no");
  if (cfg.license.contentSignal.aiInput === false) out.push("ai_input_no");
  return out;
}

/** Extra conditions that make a source unfit for the BULK action (a per-source editor decision may still apply). */
export function bulkAiSkipReason(rec: SourceRecord): { reason: string; detail?: string } | null {
  const c = rec.config;
  const hard = aiHardBlockers(c, rec.status);
  if (hard[0]) return { reason: hard[0], detail: hard.join(",") };
  if (c.license.reuse === "forbidden") return { reason: "forbidden" };
  if (c.license.reuse === "link-only")
    return { reason: "link_only", detail: "editor chose headline+link only" };
  if (c.license.botChallenged || rec.status === "blocked") return { reason: "bot_challenged" };
  if (!rec.enabled) return { reason: "disabled" };
  if (!c.license.robotsAllowsFeeds) return { reason: "robots_disallow" };
  if (!c.license.robotsCheckedAt) return { reason: "robots_unchecked" };
  if (c.license.noSnippet) return { reason: "no_snippet" };
  return null;
}

const hasAi = (c: SourceConfig) => c.license.aiProcessing !== "none";

export interface BulkAiReport {
  dryRun: boolean;
  total: number;
  enabled: { id: string; name: string; from: string; to: string }[];
  alreadyEnabled: { id: string; name: string }[];
  skipped: { id: string; name: string; reason: string; detail?: string }[];
}

/** Bulk "AI'yi ac": every source without publisher reservations gets snippet+ai+link / excerpt. */
export function bulkEnableAi(
  deps: AdminDeps,
  ingest: IngestService,
  actor: string,
  opts: { dryRun?: boolean; includeDisabled?: boolean; ids?: string[] } = {},
): BulkAiReport {
  const rep: BulkAiReport = { dryRun: !!opts.dryRun, total: 0, enabled: [], alreadyEnabled: [], skipped: [] };
  const only = opts.ids ? new Set(opts.ids) : null;
  deps.db.sqlite.transaction(() => {
    for (const rec of ingest.getSources()) {
      if (only && !only.has(rec.id)) continue;
      rep.total++;
      const name = rec.config.name;
      const skip = bulkAiSkipReason(rec);
      const reallySkip = skip && !(skip.reason === "disabled" && opts.includeDisabled) ? skip : null;
      if (reallySkip) {
        rep.skipped.push({
          id: rec.id,
          name,
          reason: reallySkip.reason,
          ...(reallySkip.detail ? { detail: reallySkip.detail } : {}),
        });
        continue;
      }
      if (
        hasAi(rec.config) &&
        ["snippet+ai+link", "snippet+ai+social", "full-licensed"].includes(rec.config.license.reuse)
      ) {
        rep.alreadyEnabled.push({ id: rec.id, name });
        continue;
      }
      const from = `${rec.config.license.reuse}/${rec.config.license.aiProcessing}`;
      if (!opts.dryRun) {
        ingest.setOverrides(rec.id, { license: { reuse: "snippet+ai+link", aiProcessing: "excerpt" } });
        logModeration(deps, {
          actor,
          action: "source.ai_enable",
          subjectKind: "source",
          subjectId: rec.id,
          reason: "bulk",
          detail: { from },
        });
      }
      rep.enabled.push({ id: rec.id, name, from, to: "snippet+ai+link/excerpt" });
    }
    if (!opts.dryRun) {
      logModeration(deps, {
        actor,
        action: "source.ai_enable_bulk",
        subjectKind: "source",
        detail: {
          enabled: rep.enabled.length,
          skipped: rep.skipped.length,
          already: rep.alreadyEnabled.length,
        },
      });
    }
  })();
  return rep;
}

export interface PatchResult {
  source: SourceRecord;
  warnings: string[];
}

export function patchSource(
  deps: AdminDeps,
  ingest: IngestService,
  id: string,
  patch: SourceOverrides & { reason?: string | undefined },
  actor: string,
): PatchResult {
  const rec = ingest.getSource(id);
  if (!rec) throw errors.notFound(`unknown source ${id}`);
  const warnings: string[] = [];
  const { reason, ...p } = patch;
  const nextAi = p.license?.aiProcessing;
  if (nextAi && nextAi !== "none") {
    const hard = aiHardBlockers(rec.config, rec.status);
    if (hard.length) {
      throw errors.blocked(
        `AI cannot be enabled: publisher reservation or takedown in force (${hard.join(", ")})`,
        {
          reasons: hard,
        },
      );
    }
  }
  if (p.enabled === true && rec.status === "taken_down") {
    throw errors.conflict("source is under a takedown; resume it explicitly with liftTakedown");
  }
  if (p.content?.mode === "full") {
    const ref = (
      p.content.fullTextLicenseRef ??
      p.license?.fullTextLicenseRef ??
      rec.config.content.fullTextLicenseRef ??
      rec.config.license.fullTextLicenseRef ??
      ""
    ).trim();
    if (!ref) {
      throw errors.validation(
        "content.mode=full requires a license reference (fullTextLicenseRef) from the publisher",
      );
    }
    warnings.push(
      "FULL TEXT: republishing complete articles needs the publisher's written license. Keep the reference on file; this is logged.",
    );
    p.license = { ...p.license, reuse: p.license?.reuse ?? "full-licensed" };
    p.content = { ...p.content, fullTextLicenseRef: ref };
  }
  let source: SourceRecord;
  try {
    source = ingest.setOverrides(id, p);
  } catch (e) {
    if (e instanceof ZodError) {
      throw errors.validation(e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), e.issues);
    }
    throw e;
  }
  logModeration(deps, {
    actor,
    action: "source.patch",
    subjectKind: "source",
    subjectId: id,
    reason: reason ?? null,
    detail: { patch: p, warnings },
  });
  return { source, warnings };
}

export function pauseSource(
  deps: AdminDeps,
  ingest: IngestService,
  id: string,
  reason: string,
  actor: string,
): void {
  const rec = ingest.getSource(id);
  if (!rec) throw errors.notFound(`unknown source ${id}`);
  if (rec.status === "taken_down") throw errors.conflict("source is under a takedown");
  ingest.setStatus(id, "paused", reason);
  logModeration(deps, { actor, action: "source.pause", subjectKind: "source", subjectId: id, reason });
}

export function resumeSource(
  deps: AdminDeps,
  ingest: IngestService,
  id: string,
  actor: string,
  opts: { liftTakedown?: boolean; reason?: string } = {},
): void {
  const rec = ingest.getSource(id);
  if (!rec) throw errors.notFound(`unknown source ${id}`);
  if (rec.status === "taken_down" && !opts.liftTakedown) {
    throw errors.conflict(
      "source is under a takedown: resolve the takedown, then resume with liftTakedown=true",
    );
  }
  ingest.setStatus(id, "active", null);
  logModeration(deps, {
    actor,
    action: rec.status === "taken_down" ? "source.lift_takedown" : "source.resume",
    subjectKind: "source",
    subjectId: id,
    reason: opts.reason ?? null,
  });
}

/** Re-checks robots/TDM and immediately tightens AI settings when the publisher now reserves rights. */
export async function refreshPolicy(deps: AdminDeps, ingest: IngestService, id: string, actor: string) {
  const res = await ingest.refreshPolicy(id);
  if (!res) throw errors.notFound(`unknown source ${id}`);
  const rec = ingest.getSource(id) as SourceRecord;
  const hard = aiHardBlockers(rec.config, rec.status);
  let tightened = false;
  if (hard.length && hasAi(rec.config)) {
    ingest.setOverrides(id, {
      license: { reuse: "snippet+link", aiProcessing: "none", socialImages: false },
      content: { fetchArticleForAI: false },
    });
    tightened = true;
  }
  logModeration(deps, {
    actor,
    action: "source.refresh_policy",
    subjectKind: "source",
    subjectId: id,
    detail: { tdm: res.tdm, blockers: hard, tightened },
  });
  return { ...res, blockers: hard, tightened, source: ingest.getSource(id) as SourceRecord };
}

// ---------------------------------------------------------------------------------------------
// intake: discover / test / add
// ---------------------------------------------------------------------------------------------

export interface IntakeOptions {
  fetcher?: DiscoverOptions["fetcher"] | undefined;
  fetchOptions?: DiscoverOptions["fetchOptions"] | undefined;
  sourcesDir?: string | undefined;
  now?: (() => number) | undefined;
  robots?: DiscoverOptions["robots"] | undefined;
}

const discoverOpts = (ingest: IngestService, o: IntakeOptions): DiscoverOptions => ({
  robots: o.robots ?? ingest.robots,
  limiter: ingest.limiter,
  ...(o.fetcher ? { fetcher: o.fetcher } : {}),
  ...(o.fetchOptions ? { fetchOptions: o.fetchOptions } : {}),
  ...(o.now ? { now: o.now } : {}),
});

export async function discoverSource(
  ingest: IngestService,
  input: string,
  o: IntakeOptions = {},
): Promise<IntakeResult> {
  const res = await autodiscoverFeeds(input, discoverOpts(ingest, o));
  if (res.proposal)
    res.proposal = { ...res.proposal, source: applyOwnerDefaults(res.proposal.source).source };
  return res;
}

/** Dry run of one feed: fetch + parse + validate, nothing persisted. */
export async function testFeed(
  ingest: IngestService,
  input: {
    url: string;
    type?: FeedConfig["type"] | undefined;
    html?: FeedConfig["html"] | undefined;
    homepage?: string | undefined;
  },
  o: IntakeOptions = {},
): Promise<ValidationReport> {
  const u = new URL(input.url);
  const feed = {
    url: input.url,
    type: input.type ?? "rss",
    category: null,
    label: "Test",
    intervalMin: 30,
    encoding: "utf-8",
    html: input.html ?? null,
    maxItems: 40,
    maxAgeDays: 14,
    dateTimeZone: "Europe/Nicosia",
    truncateAfter: null,
    ogImageFallback: false,
    enabled: true,
  } as FeedConfig;
  const source = SourceConfigSchema.parse({
    id: slugifyTr(u.hostname.replace(/^www\./, "").split(".")[0] ?? "test") || "test",
    name: u.hostname,
    shortName: u.hostname,
    homepage: input.homepage ?? `${u.origin}/`,
    enabled: false,
    feeds: [feed],
  });
  return validateFeedCandidate(feed, source, {
    ...discoverOpts(ingest, o),
    robots: o.robots ?? ingest.robots,
    limiter: ingest.limiter,
  });
}

/**
 * Owner-supplied defaults (BRIEF 16): snippet+ai+link and aiProcessing excerpt, unless robots/TDM/
 * Content-Signal/noai/snippet signals or a bot challenge forbid it. Returns the reasons it was withheld.
 */
export function applyOwnerDefaults(src: SourceConfig): {
  source: SourceConfig;
  aiEnabled: boolean;
  withheld: string[];
} {
  const lic = src.license;
  const withheld: string[] = [];
  if (lic.tdmReservation) withheld.push("tdm_reservation");
  if (lic.contentSignal.aiTrain === false) withheld.push("ai_train_no");
  if (lic.contentSignal.aiInput === false) withheld.push("ai_input_no");
  if (lic.noSnippet) withheld.push("no_snippet");
  if (lic.botChallenged) withheld.push("bot_challenged");
  if (!lic.robotsAllowsFeeds) withheld.push("robots_disallow");
  const explicit = lic.reuse !== "snippet+link" || lic.aiProcessing !== "none";
  if (explicit) return { source: { ...src, origin: "user" }, aiEnabled: hasAi(src), withheld: [] };
  const notes = (n: string) => (lic.notes ? `${lic.notes}; ${n}` : n);
  if (withheld.length) {
    return {
      source: {
        ...src,
        origin: "user",
        license: { ...lic, notes: notes(`${OWNER_NOTE}; AI withheld: ${withheld.join(",")}`) },
      },
      aiEnabled: false,
      withheld,
    };
  }
  return {
    source: {
      ...src,
      origin: "user",
      license: { ...lic, reuse: "snippet+ai+link", aiProcessing: "excerpt", notes: notes(OWNER_NOTE) },
    },
    aiEnabled: true,
    withheld,
  };
}

export interface AddSourceResult {
  id: string;
  added: boolean;
  enabled: boolean;
  aiEnabled: boolean;
  aiWithheld: string[];
  report: ValidationReport | null;
  file: string;
}

export async function addSource(
  deps: AdminDeps,
  ingest: IngestService,
  input: { url?: string | undefined; source?: unknown; enable?: boolean | undefined },
  actor: string,
  o: IntakeOptions = {},
): Promise<AddSourceResult> {
  let src: SourceConfig;
  let report: ValidationReport | null = null;
  if (input.source) {
    const parsed = SourceConfigSchema.safeParse(input.source);
    if (!parsed.success) {
      throw errors.validation(
        parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
        parsed.error.issues,
      );
    }
    src = parsed.data;
  } else if (input.url) {
    const found = await autodiscoverFeeds(input.url, discoverOpts(ingest, o));
    if (!found.proposal) {
      throw errors.badRequest("no valid feed found", {
        errors: found.errors,
        tried: found.tried.map((t) => ({ url: t.feedUrl, ok: t.ok, error: t.error })),
      });
    }
    src = found.proposal.source;
    report = found.proposal.report;
  } else {
    throw errors.validation("url or source is required");
  }
  const d = applyOwnerDefaults(src);
  const wantEnable = input.enable ?? true;
  const enabled = wantEnable && d.source.license.reuse !== "forbidden" && (report ? report.ok : true);
  const final = SourceConfigSchema.parse({ ...d.source, enabled, origin: "user" });
  const dir = o.sourcesDir ?? DEFAULT_SOURCES_DIR;
  const file = join(dir, "user.json");
  const w = writeUserSources(file, [final]);
  ingest.init();
  logModeration(deps, {
    actor,
    action: "source.add",
    subjectKind: "source",
    subjectId: final.id,
    reason: input.url ?? "manual",
    detail: { enabled, aiEnabled: d.aiEnabled, aiWithheld: d.withheld, replaced: w.replaced.length > 0 },
  });
  return {
    id: final.id,
    added: w.added.length > 0,
    enabled,
    aiEnabled: d.aiEnabled,
    aiWithheld: d.withheld,
    report,
    file,
  };
}
