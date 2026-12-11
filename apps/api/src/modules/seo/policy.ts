import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  articlePath,
  type CategorySlug,
  effectiveSourcePolicy,
  type IndexationDecision,
  type IndexationPolicy,
  IndexationPolicySchema,
  type SourceConfig,
  storyPath,
} from "@ada/shared";
import type { articles, stories } from "../../db/schema";
import type { ModuleDeps } from "../images/deps";

export type ArticleRow = typeof articles.$inferSelect;
export type StoryRow = typeof stories.$inferSelect;

export const POLICY_PATH = fileURLToPath(
  new URL("../../../data/seo/indexation-policy.json", import.meta.url),
);
let cached: IndexationPolicy | null = null;
/** Machine-readable policy (apps/api/data/seo/indexation-policy.json), validated once. */
export function loadIndexationPolicy(path = POLICY_PATH): IndexationPolicy {
  if (path !== POLICY_PATH) return IndexationPolicySchema.parse(JSON.parse(readFileSync(path, "utf8")));
  cached ??= IndexationPolicySchema.parse(JSON.parse(readFileSync(path, "utf8")));
  return cached;
}

/** Facts about a subject that the pure decision needs (loaded by `loadIndexFacts`). */
export interface IndexFacts {
  /** a gated, status=ok AI summary exists for this subject */
  hasUniqueAiSummary: boolean;
  /** characters of our own gated AI text (summary + body/synthesis) */
  ownChars: number;
  /** an allowed, non-purged proxied image exists */
  hasImage: boolean;
  sourceSnippetsAllowed: boolean;
  sourceAiAllowed: boolean;
  /** stories: gated AI texts (summary/synthesis) and sources that contributed an allowed excerpt */
  gatedAiTexts: number;
  sourcesWithExcerpts: number;
}
const NO_FACTS: IndexFacts = {
  hasUniqueAiSummary: false,
  ownChars: 0,
  hasImage: false,
  sourceSnippetsAllowed: false,
  sourceAiAllowed: false,
  gatedAiTexts: 0,
  sourcesWithExcerpts: 0,
};

const isStory = (s: ArticleRow | StoryRow): s is StoryRow => "articleCount" in s;

/**
 * Pure indexation decision (ARCHITECTURE section 4, CONTENT-POLICY). Index only when every rule holds;
 * otherwise `noindex,follow` (canonical points to the Story, see buildSeoBlock) and the reason codes say
 * why. hidden/taken-down subjects are 410 Gone. Unknown facts count against indexing.
 */
export function indexabilityOf(
  subject: ArticleRow | StoryRow,
  policy: IndexationPolicy = loadIndexationPolicy(),
  factsIn: Partial<IndexFacts> = {},
): IndexationDecision & { kind: "article" | "story" } {
  const f = { ...NO_FACTS, ...factsIn };
  const kind = isStory(subject) ? "story" : "article";
  if (policy.goneStates.includes(subject.state)) {
    return {
      kind,
      indexable: false,
      robots: policy.robots.gone,
      status: 410,
      reasons: [`gone:${subject.state}`],
    };
  }
  const reasons: string[] = [];
  if (subject.state === "duplicate") reasons.push("duplicate");
  if (subject.state === "merged") reasons.push("merged");
  const rule = isStory(subject) ? policy.story : policy.article;
  const sens = subject.sensitiveClass;
  if (sens && (rule.sensitiveClasses === "any" || rule.sensitiveClasses.includes(sens)))
    reasons.push("sensitive");
  if (rule.electionPolitical === "noindex" && (subject.electionPolitical || sens === "election"))
    reasons.push("election_political");
  if (isStory(subject)) {
    const p = policy.story;
    if (f.gatedAiTexts < p.minGatedAiTexts && f.sourcesWithExcerpts < p.minSourcesWithExcerpts)
      reasons.push("thin_content");
  } else {
    const p = policy.article;
    if (p.requireSnippetsAllowed && !f.sourceSnippetsAllowed) reasons.push("source_snippets_disallowed");
    if (p.requireAiAllowed && !f.sourceAiAllowed) reasons.push("source_ai_disallowed");
    if (!f.hasUniqueAiSummary && f.ownChars < p.minOwnChars) reasons.push("thin_content");
    if (!f.hasImage && !p.brandedFallbackCountsAsImage) reasons.push("no_image");
  }
  const indexable = reasons.length === 0;
  return {
    kind,
    indexable,
    robots: indexable ? policy.robots.index : policy.robots.noindex,
    status: 200,
    reasons,
  };
}

// ---------- facts from the database ----------
const srcCache = new WeakMap<object, Map<string, { snippets: boolean; ai: boolean }>>();
function sourceFlags(deps: ModuleDeps, sourceId: string) {
  let m = srcCache.get(deps.db);
  if (!m) {
    m = new Map();
    srcCache.set(deps.db, m);
  }
  const hit = m.get(sourceId);
  if (hit) return hit;
  const row = deps.db.sqlite.prepare("SELECT config, status FROM sources WHERE id = ?").get(sourceId) as
    | { config: string; status: string }
    | undefined;
  let out = { snippets: false, ai: false };
  if (row && row.status !== "taken_down") {
    try {
      const p = effectiveSourcePolicy(JSON.parse(row.config) as SourceConfig);
      out = { snippets: p.excerptAllowed, ai: p.aiAllowed };
    } catch {
      /* unparsable config: stay conservative */
    }
  }
  m.set(sourceId, out);
  return out;
}
/** Drop memoised source flags (call after a source policy change; the job does it every run). */
export function resetFactCaches(deps: ModuleDeps): void {
  srcCache.delete(deps.db);
}

const OWN_TEXT_KINDS = ["summary", "synthesis", "article_body"];
export function loadIndexFacts(deps: ModuleDeps, subject: ArticleRow | StoryRow): IndexFacts {
  const sq = deps.db.sqlite;
  if (isStory(subject)) {
    const ai = sq
      .prepare(
        "SELECT COUNT(*) AS n FROM ai_outputs WHERE subject_kind = 'story' AND subject_id = ? AND status = 'ok' AND kind IN ('summary','synthesis') AND length(coalesce(output_text,'')) > 0",
      )
      .get(subject.id) as { n: number };
    const arts = sq
      .prepare(
        "SELECT DISTINCT a.source_id AS sid FROM story_articles sa CROSS JOIN articles a ON a.id = sa.article_id WHERE sa.story_id = ? AND a.state = 'visible' AND length(a.excerpt) > 0",
      )
      .all(subject.id) as Array<{ sid: string }>;
    const withExcerpt = arts.filter((a) => sourceFlags(deps, a.sid).snippets).length;
    return { ...NO_FACTS, gatedAiTexts: ai.n, sourcesWithExcerpts: withExcerpt, hasImage: true };
  }
  const outs = sq
    .prepare(
      `SELECT kind, length(coalesce(output_text,'')) AS len FROM ai_outputs
       WHERE subject_kind = 'article' AND subject_id = ? AND status = 'ok' AND kind IN (${OWN_TEXT_KINDS.map(() => "?").join(",")})`,
    )
    .all(subject.id, ...OWN_TEXT_KINDS) as Array<{ kind: string; len: number }>;
  const img = sq
    .prepare(
      "SELECT 1 AS x FROM article_images WHERE article_id = ? AND allowed = 1 AND purged_at IS NULL LIMIT 1",
    )
    .get(subject.id);
  const flags = sourceFlags(deps, subject.sourceId);
  return {
    hasUniqueAiSummary: outs.some((o) => o.kind === "summary" && o.len >= 40),
    ownChars: outs.reduce((n, o) => n + o.len, 0),
    hasImage: !!img,
    sourceSnippetsAllowed: flags.snippets,
    sourceAiAllowed: flags.ai,
    gatedAiTexts: 0,
    sourcesWithExcerpts: 0,
  };
}

/** Decision for one stored row (loads facts, then applies the pure policy). */
export function evaluateIndexability(
  deps: ModuleDeps,
  subject: ArticleRow | StoryRow,
  policy = loadIndexationPolicy(),
) {
  return indexabilityOf(subject, policy, loadIndexFacts(deps, subject));
}

export interface RefreshChange {
  kind: "article" | "story";
  id: string;
  shortId: string;
  path: string;
  from: boolean;
  to: boolean;
  reasons: string[];
}
export interface RefreshTouched extends RefreshChange {
  updatedAt: string;
  status: 200 | 410;
}
/** Web path of a stored row (articles live below their category, stories under /haber). */
export const pathOfRow = (
  kind: "article" | "story",
  r: { category: string; slug: string; shortId: string },
) =>
  kind === "article"
    ? articlePath(r.category as CategorySlug, r.slug, r.shortId)
    : storyPath(r.slug, r.shortId);

/**
 * Recompute `indexable` for rows updated at or after `sinceIso` (oldest first, at most `limit` per
 * table) and persist differences. `changes` lists flips; `touched` lists every visited row so the
 * IndexNow job can also announce updated pages and advance its cursor.
 */
export function refreshIndexability(
  deps: ModuleDeps,
  opts: { sinceIso?: string; limit?: number } = {},
): { checked: number; changes: RefreshChange[]; touched: RefreshTouched[] } {
  resetFactCaches(deps);
  const policy = loadIndexationPolicy();
  const limit = opts.limit ?? 2000;
  const since = opts.sinceIso ?? "1970-01-01T00:00:00.000Z";
  const sq = deps.db.sqlite;
  const changes: RefreshChange[] = [];
  const touched: RefreshTouched[] = [];
  let checked = 0;
  const run = (kind: "article" | "story") => {
    const table = kind === "article" ? "articles" : "stories";
    const rows = sq
      .prepare(`SELECT * FROM ${table} WHERE updated_at >= ? ORDER BY updated_at ASC LIMIT ?`)
      .all(since, limit) as Array<Record<string, unknown>>;
    const upd = sq.prepare(`UPDATE ${table} SET indexable = ? WHERE id = ?`);
    for (const raw of rows) {
      const row = camel(raw) as unknown as ArticleRow | StoryRow;
      const d = evaluateIndexability(deps, row, policy);
      checked++;
      const was = row.indexable === true;
      const base = {
        kind,
        id: row.id,
        shortId: row.shortId,
        path: pathOfRow(kind, row),
        from: was,
        to: d.indexable,
        reasons: d.reasons,
      };
      touched.push({ ...base, updatedAt: row.updatedAt, status: d.status });
      if (was !== d.indexable) {
        upd.run(d.indexable ? 1 : 0, row.id);
        changes.push(base);
      }
    }
  };
  run("article");
  run("story");
  return { checked, changes, touched };
}

/**
 * Safety net for the cursor pass: facts such as AI text or source policy can change without bumping
 * `updated_at`, so a rotating slice of ALL rows (by id, `limit` per table per call) is re-evaluated
 * and flips are persisted. The position is kept in `settings` (`seo.sweep.cursor`) and wraps around.
 */
export function sweepIndexability(
  deps: ModuleDeps,
  opts: { limit?: number } = {},
): { checked: number; changes: RefreshChange[] } {
  resetFactCaches(deps);
  const policy = loadIndexationPolicy();
  const limit = opts.limit ?? 300;
  const sq = deps.db.sqlite;
  const KEY = "seo.sweep.cursor";
  let cur: Record<string, string> = {};
  try {
    const r = sq.prepare("SELECT value FROM settings WHERE key = ?").get(KEY) as
      | { value: string }
      | undefined;
    if (r) cur = JSON.parse(r.value) as Record<string, string>;
  } catch {
    cur = {};
  }
  const changes: RefreshChange[] = [];
  let checked = 0;
  for (const kind of ["article", "story"] as const) {
    const table = kind === "article" ? "articles" : "stories";
    const rows = sq
      .prepare(`SELECT * FROM ${table} WHERE id > ? ORDER BY id ASC LIMIT ?`)
      .all(cur[kind] ?? "", limit) as Array<Record<string, unknown>>;
    const upd = sq.prepare(`UPDATE ${table} SET indexable = ? WHERE id = ?`);
    for (const raw of rows) {
      const row = camel(raw) as unknown as ArticleRow | StoryRow;
      const d = evaluateIndexability(deps, row, policy);
      checked++;
      if (row.indexable !== d.indexable) {
        upd.run(d.indexable ? 1 : 0, row.id);
        changes.push({
          kind,
          id: row.id,
          shortId: row.shortId,
          path: pathOfRow(kind, row),
          from: row.indexable === true,
          to: d.indexable,
          reasons: d.reasons,
        });
      }
    }
    cur[kind] = rows.length < limit ? "" : (rows.at(-1)?.id as string);
  }
  sq.prepare(
    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
  ).run(KEY, JSON.stringify(cur), new Date(deps.clock.now()).toISOString());
  return { checked, changes };
}

/**
 * Re-evaluates EVERY article and story once (chunks of `limit`, resuming from the start). Run on boot so a
 * source-config or policy change that happened while the server was down is reflected immediately instead of
 * after the rotating sweep has crawled the whole table (about 35 min on 5k stories).
 */
export function fullSweepIndexability(
  deps: ModuleDeps,
  opts: { limit?: number; maxPasses?: number } = {},
): { checked: number; changes: RefreshChange[] } {
  const KEY = "seo.sweep.cursor";
  const sq = deps.db.sqlite;
  sq.prepare("DELETE FROM settings WHERE key = ?").run(KEY);
  const total = { checked: 0, changes: [] as RefreshChange[] };
  for (let i = 0; i < (opts.maxPasses ?? 100); i++) {
    const r = sweepIndexability(deps, { limit: opts.limit ?? 1000 });
    total.checked += r.checked;
    total.changes.push(...r.changes);
    const row = sq.prepare("SELECT value FROM settings WHERE key = ?").get(KEY) as
      | { value: string }
      | undefined;
    const cur = row ? (JSON.parse(row.value) as Record<string, string>) : {};
    if (!cur.article && !cur.story) break;
  }
  return total;
}

function camel(o: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) out[k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
  // drizzle booleans are 0/1 in raw rows
  for (const k of ["electionPolitical", "indexable", "aiBlocked", "isBreaking", "isFeatured"]) {
    if (k in out) out[k] = out[k] === 1 || out[k] === true;
  }
  return out;
}

// ---------- URL-level rules ----------
const TRACKING = /^(utm_|mc_|pk_|ga_)|^(fbclid|gclid|igshid|yclid|msclkid|ref)$/i;
const NEVER_PREFIX = ["/ara", "/search", "/admin", "/api", "/v1", "/l/", "/og/", "/img/"];

/** Strip tracking parameters and fragments; keep only `?page=n` (n > 1). */
export function canonicalizeUrl(raw: string, base = "http://x"): string {
  const u = new URL(raw, base);
  const keep = new URLSearchParams();
  const page = Number(u.searchParams.get("page"));
  if (Number.isInteger(page) && page > 1) keep.set("page", String(page));
  u.search = keep.toString();
  u.hash = "";
  return raw.startsWith("http") ? u.toString() : `${u.pathname}${u.search}`;
}

/** Search, filtered, parameterised, deep-paginated and utility URLs are never indexable. */
export function isUrlIndexable(rawPathWithQuery: string, policy = loadIndexationPolicy()): boolean {
  const u = new URL(rawPathWithQuery, "http://x");
  if (NEVER_PREFIX.some((p) => u.pathname === p.replace(/\/$/, "") || u.pathname.startsWith(p))) return false;
  for (const k of u.searchParams.keys()) {
    if (k === "page") continue;
    if (TRACKING.test(k)) continue; // canonicalised away: the clean URL is what gets indexed
    return false;
  }
  const page = Number(u.searchParams.get("page") ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > policy.hubs.crawlablePaginationMaxPage) return false;
  return true;
}
