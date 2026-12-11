import { foldTr, LIMITS, type SourceConfig } from "@ada/shared";
import { defaultIsElectionMode, type ElectionModeFn } from "../content/election";
import { canAutopost, type StoryRow } from "../content/policy";
import type { Deps } from "../content/types";
import type { PushRules } from "./rules";

export interface StoryInfo {
  row: {
    id: string;
    short_id: string;
    slug: string;
    region: string;
    category: string;
    title: string;
    titles: string[];
    is_breaking: number;
    source_count: number;
    heat: number;
    districts: string[];
    first_published_at: string;
    last_published_at: string;
    breaking_at: string | null;
    lead_article_id: string | null;
  };
  policyRow: Pick<
    StoryRow,
    "state" | "sensitiveClass" | "electionPolitical" | "aiBlocked" | "lastPublishedAt"
  >;
  sources: SourceConfig[];
  sourceIds: string[];
  topicSlugs: string[];
  official: boolean;
  inactiveSource: boolean;
  /** first report per distinct source (ms), with weight and kind */
  reports: { sourceId: string; firstAt: number; weight: number; kind: string }[];
}

interface StoryRaw {
  id: string;
  short_id: string;
  slug: string;
  region: string;
  category: string;
  original_title: string;
  neutral_title: string | null;
  is_breaking: number;
  source_count: number;
  heat: number;
  state: string;
  sensitive_class: string | null;
  election_political: number;
  ai_blocked: number;
  first_published_at: string;
  last_published_at: string;
  breaking_at: string | null;
  lead_article_id: string | null;
  districts: string | null;
}

export function loadStory(deps: Pick<Deps, "db">, storyId: string): StoryInfo | null {
  const { sqlite } = deps.db;
  const s = sqlite
    .prepare(
      `SELECT id, short_id, slug, region, category, original_title, neutral_title, is_breaking, source_count, heat, state,
              sensitive_class, election_political, ai_blocked, first_published_at, last_published_at, breaking_at,
              lead_article_id, districts
       FROM stories WHERE id = ?`,
    )
    .get(storyId) as StoryRaw | undefined;
  if (!s) return null;
  const srcRows = sqlite
    .prepare(
      `SELECT src.id, src.kind, src.status, src.reuse, src.ai_processing, src.config, src.weight,
              MIN(a.published_at) AS first_at
       FROM story_articles sa JOIN articles a ON a.id = sa.article_id JOIN sources src ON src.id = a.source_id
       WHERE sa.story_id = ? AND a.state = 'visible' GROUP BY src.id`,
    )
    .all(storyId) as {
    id: string;
    kind: string;
    status: string;
    reuse: string;
    ai_processing: string;
    config: string;
    weight: number;
    first_at: string;
  }[];
  const sources = srcRows.map((r) => {
    const cfg = JSON.parse(r.config) as SourceConfig;
    // The hot columns are the admin-editable truth (denormalized copy of license.*).
    cfg.license = {
      ...cfg.license,
      reuse: r.reuse as SourceConfig["license"]["reuse"],
      aiProcessing: r.ai_processing as SourceConfig["license"]["aiProcessing"],
    };
    return cfg;
  });
  const topicSlugs = (
    sqlite
      .prepare("SELECT t.slug FROM story_topics st JOIN topics t ON t.id = st.topic_id WHERE st.story_id = ?")
      .all(storyId) as { slug: string }[]
  ).map((r) => r.slug);
  let districts: string[] = [];
  try {
    districts = s.districts ? (JSON.parse(s.districts) as string[]) : [];
  } catch {
    districts = [];
  }
  return {
    row: {
      id: s.id,
      short_id: s.short_id,
      slug: s.slug,
      region: s.region,
      category: s.category,
      title: s.neutral_title ?? s.original_title,
      titles: [s.original_title, s.neutral_title ?? ""].filter(Boolean),
      is_breaking: s.is_breaking,
      source_count: s.source_count,
      heat: s.heat,
      districts,
      first_published_at: s.first_published_at,
      last_published_at: s.last_published_at,
      breaking_at: s.breaking_at,
      lead_article_id: s.lead_article_id,
    },
    policyRow: {
      state: s.state,
      sensitiveClass: s.sensitive_class,
      electionPolitical: Boolean(s.election_political),
      aiBlocked: Boolean(s.ai_blocked),
      lastPublishedAt: s.last_published_at,
    },
    sources,
    sourceIds: srcRows.map((r) => r.id),
    topicSlugs,
    official: srcRows.some((r) => r.kind === "official"),
    inactiveSource: srcRows.some((r) => r.status === "taken_down" || r.status === "blocked"),
    reports: srcRows
      .map((r) => ({ sourceId: r.id, firstAt: Date.parse(r.first_at), weight: r.weight, kind: r.kind }))
      .filter((r) => Number.isFinite(r.firstAt)),
  };
}

interface PolicyDeps extends Deps {
  isElectionMode?: ElectionModeFn;
}

/** Legal gate (CONTENT-POLICY sections 6, 9, 10): never relaxed by any rule. */
export function legalGate(deps: PolicyDeps, info: StoryInfo): string[] {
  const election = (deps.isElectionMode ?? defaultIsElectionMode)(deps);
  const res = canAutopost({
    story: info.policyRow,
    sources: info.sources,
    electionMode: election,
    now: new Date(deps.clock.now()),
  });
  const reasons = [...res.reasons];
  if (info.inactiveSource) reasons.push("source-inactive");
  return [...new Set(reasons)];
}

/** Legacy gate used by `maybePushBreaking` without rules: legal gate + rank flag + 2 sources (or official). */
export function breakingPolicy(deps: PolicyDeps, info: StoryInfo): { ok: boolean; reasons: string[] } {
  const reasons = legalGate(deps, info);
  if (!info.row.is_breaking) reasons.push("not-breaking");
  if (info.row.source_count < 2 && !info.official) reasons.push("single-source");
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}

// ---------------------------------------------------------------------------------------------------------
// rule based detection
// ---------------------------------------------------------------------------------------------------------

export interface Signals {
  sources: number;
  /** best window (rules.breaking.windowMin) */
  windowSources: number;
  windowWeight: number;
  authority: boolean;
  /** most distinct sources inside any velocityWindowMin window */
  velocity: number;
  keyword: string | null;
  region: string;
  category: string;
  rankFlag: boolean;
  heat: number;
  /** ms epoch of the first and of the trigger-completing report */
  firstReportAt: number | null;
  triggerAt: number | null;
}

export interface Verdict {
  tier: "breaking" | "important" | null;
  /** Why this tier (trigger names). */
  triggers: string[];
  /** Why not: rule or legal blocks. */
  blocked: string[];
  signals: Signals;
}

const AUTHORITY_KINDS = new Set(["agency", "official"]);

/** Sliding window over sorted first-report times: best distinct-source count (+weight, +authority) in `winMs`. */
function bestWindow(
  reps: StoryInfo["reports"],
  winMs: number,
  authorityWeight: number,
): { n: number; w: number; authority: boolean; end: number } {
  const sorted = [...reps].sort((a, b) => a.firstAt - b.firstAt);
  let best = { n: 0, w: 0, authority: false, end: 0 };
  for (let a = 0; a < sorted.length; a++) {
    const start = (sorted[a] as { firstAt: number }).firstAt;
    const win = sorted.filter((r) => r.firstAt >= start && r.firstAt - start <= winMs);
    const w = win.reduce((s, r) => s + r.weight, 0);
    const authority = win.some((r) => AUTHORITY_KINDS.has(r.kind) && r.weight >= authorityWeight);
    const end = Math.max(...win.map((r) => r.firstAt));
    if (win.length > best.n || (win.length === best.n && w > best.w))
      best = { n: win.length, w, authority, end };
  }
  return best;
}

const foldHas = (haystack: string, needle: string) => foldTr(haystack).includes(foldTr(needle).trim());

export function evaluateStory(
  deps: PolicyDeps,
  info: StoryInfo,
  rules: PushRules,
  electionMode: boolean,
): Verdict {
  const now = deps.clock.now();
  const b = rules.breaking;
  const blocked: string[] = [];
  const allowed = info.reports.filter(
    (r) =>
      !rules.sources.deny.includes(r.sourceId) &&
      (rules.sources.allowOnly.length === 0 || rules.sources.allowOnly.includes(r.sourceId)),
  );
  const win = bestWindow(allowed, b.windowMin * 60_000, b.authorityWeight);
  const vel = bestWindow(allowed, b.velocityWindowMin * 60_000, b.authorityWeight);
  const keyword = b.keywords.find((k) => info.row.titles.some((t) => foldHas(t, k))) ?? null;
  const signals: Signals = {
    sources: allowed.length,
    windowSources: win.n,
    windowWeight: Math.round(win.w * 100) / 100,
    authority: win.authority,
    velocity: vel.n,
    keyword,
    region: info.row.region,
    category: info.row.category,
    rankFlag: info.row.is_breaking === 1,
    heat: info.row.heat,
    firstReportAt: allowed.length ? Math.min(...allowed.map((r) => r.firstAt)) : null,
    triggerAt: win.n ? win.end : null,
  };

  if (!rules.autoEnabled) blocked.push("auto-disabled");
  if (allowed.length === 0) blocked.push("no-allowed-source");
  if (rules.categories[info.row.category] === false) blocked.push(`category:${info.row.category}`);
  if (!b.regions.includes(info.row.region as "kktc" | "tr" | "world"))
    blocked.push(`region:${info.row.region}`);
  if (info.topicSlugs.some((t) => rules.topics.deny.includes(t))) blocked.push("topic-denied");
  if (rules.topics.allowOnly.length > 0 && !info.topicSlugs.some((t) => rules.topics.allowOnly.includes(t)))
    blocked.push("topic-not-allowed");
  if (electionMode && rules.electionMode === "pause-auto") blocked.push("election-paused");
  if (
    electionMode &&
    rules.electionMode === "official-only" &&
    !allowed.some((r) => AUTHORITY_KINDS.has(r.kind))
  )
    blocked.push("election-official-only");
  const maxAgeMs = Math.min(b.maxAgeHours, LIMITS.breakingMaxAgeHours) * 3_600_000;
  if (now - Date.parse(info.row.last_published_at) > maxAgeMs) blocked.push("too-old");
  blocked.push(...legalGate(deps, info));

  const triggers: string[] = [];
  if (b.enabled) {
    if (win.n >= b.minSources && win.w >= b.minWeightSum) triggers.push("multi-source");
    if (win.authority && win.n >= b.minSourcesAuthority) triggers.push("authority");
    if (keyword && win.n >= b.keywordMinSources) triggers.push(`keyword:${keyword.trim()}`);
    if (vel.n >= b.velocitySources) triggers.push("velocity");
    if (b.useRankFlag && info.row.is_breaking === 1 && allowed.length >= 2) triggers.push("rank-flag");
  }
  let tier: Verdict["tier"] = null;
  if (triggers.length > 0) tier = "breaking";
  else if (
    rules.important.enabled &&
    allowed.length >= rules.important.minSources &&
    info.row.heat >= rules.important.minHeat
  ) {
    tier = "important";
    triggers.push("important");
  }
  const reasons = [...new Set(blocked)];
  return { tier: reasons.length > 0 ? null : tier, triggers, blocked: reasons, signals };
}
