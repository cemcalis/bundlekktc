import { createHash } from "node:crypto";
import { effectiveSourcePolicy, type KeyPoint, type SensitiveClass, type SourceConfig } from "@ada/shared";
import { defaultIsElectionMode } from "../content/election";
import { clampExcerpt } from "../content/policy";
import { fetchPrivateText } from "../content/private-text";
import { loadContestedTerms } from "../content/terms";
import { estimateCost, ProviderError } from "./anthropic";
import { makeFocus, makeSimilarity } from "./coherence";
import { type OwnerDefaults, ownerDefaults, withOwnerDefault } from "./defaults";
import { EXTRACTIVE_MODEL } from "./extractive";
import {
  type GateItem,
  type GateVerdict,
  type GenOutput,
  gateElection,
  gateEvidence,
  gateSource,
  gateTopic,
  type OutputGateReport,
  runOutputGates,
  type StoryFacts,
} from "./gates";
import { generateWithGates } from "./generate";
import { PIPELINE_PROMPT_VERSION as PROMPT_VERSION } from "./prompts-local";
import { TieredProvider } from "./runtime";
import { extractiveFor, isLlm, providerFor } from "./select";
import {
  budgetLeft,
  findRows,
  nowOf,
  type OutputRow,
  recordUsage,
  supersedeOthers,
  upsertOutput,
} from "./store";
import type {
  AiDeps,
  AiInputItem,
  ArticleAi,
  GateId,
  LlmPriority,
  LlmProvider,
  LlmRequest,
  LlmResult,
  StoryAi,
  StoryGen,
  StoryTags,
} from "./types";

const sha = (s: string): string => createHash("sha256").update(s).digest("hex");

/** After an LLM outage the extractive result is served this long before the LLM is tried again. */
export const RETRY_AFTER_MS = 30 * 60_000;
const GATE_MODEL = "gate";

// ------------------------------------------------------------------ providers + budget
export { extractiveFor, isLlm, providerFor };

export class BudgetExceededError extends Error {
  constructor() {
    super("daily AI budget exhausted");
    this.name = "BudgetExceededError";
  }
}

/**
 * Budget-guarded provider call; records usage in ai_usage_daily. Free providers (local models) skip the USD guard.
 * In auto mode with a key, an exhausted budget downgrades a high-priority request to the free local model.
 */
export async function callProvider(deps: AiDeps, provider: LlmProvider, req: LlmRequest): Promise<LlmResult> {
  let r = req;
  if (isLlm(provider)) {
    const tiered = provider instanceof TieredProvider ? provider : null;
    const effective = tiered ? tiered.tier(r) : provider;
    if (!effective.free) {
      const est = estimateCost(
        effective.modelFor(r.tier),
        JSON.stringify(r.payload).length + 3000,
        r.maxTokens ?? 1500,
      );
      if (budgetLeft(deps) < est) {
        if (!tiered) throw new BudgetExceededError();
        r = { ...r, priority: "normal" };
      }
    }
  }
  let res: LlmResult;
  try {
    res = await provider.complete(r);
  } catch (err) {
    // Claude failed (outage/quota): the free local model is the next tier, not extractive
    if (
      provider instanceof TieredProvider &&
      r.priority === "high" &&
      err instanceof ProviderError &&
      err.kind === "api"
    ) {
      res = await provider.complete({ ...r, priority: "normal" });
    } else throw err;
  }
  if (res.usage.tokensIn > 0 || res.costUsd > 0) recordUsage(deps, res.model, res.usage, res.costUsd);
  return res;
}

// ------------------------------------------------------------------ loading
export interface LoadedItem extends GateItem {
  articleTextForAI: boolean;
}

interface ItemRow {
  id: string;
  short_id: string;
  source_id: string;
  source_name: string;
  config: string;
  source_status: string;
  reuse: string;
  ai_processing: string;
  content_mode: string;
  title: string;
  excerpt: string;
  published_at: string;
  sensitive_class: string | null;
  election_political: number;
}

function toItem(r: ItemRow, d: OwnerDefaults): LoadedItem {
  let policy: ReturnType<typeof effectiveSourcePolicy>;
  try {
    const cfg = JSON.parse(r.config) as SourceConfig;
    // hot columns are the admin-editable truth (denormalized copy of license.*)
    cfg.license = withOwnerDefault(
      {
        ...cfg.license,
        reuse: r.reuse as SourceConfig["license"]["reuse"],
        aiProcessing: r.ai_processing as SourceConfig["license"]["aiProcessing"],
      },
      { id: r.source_id, status: r.source_status },
      d,
    );
    policy = effectiveSourcePolicy(cfg);
  } catch {
    policy = effectiveSourcePolicy({
      license: { reuse: "link-only" },
      content: {},
      images: {},
    } as unknown as SourceConfig);
  }
  const active = r.source_status !== "taken_down";
  return {
    articleId: r.id,
    shortId: r.short_id,
    sourceId: r.source_id,
    sourceName: r.source_name,
    title: r.title,
    excerpt: clampExcerpt(r.excerpt, policy),
    publishedAt: r.published_at,
    aiAllowed: policy.aiAllowed && active,
    excerptAllowed: policy.excerptAllowed,
    articleTextForAI: policy.articleTextForAI,
    sensitiveClass: r.sensitive_class as SensitiveClass | null,
    electionPolitical: r.election_political === 1,
  };
}

const ITEM_SELECT = `SELECT a.id, a.short_id, a.source_id, s.name AS source_name, s.config, s.status AS source_status, s.reuse,
  s.ai_processing, s.content_mode, a.title, a.excerpt, a.published_at, a.sensitive_class, a.election_political
  FROM articles a JOIN sources s ON s.id = a.source_id`;

export function loadStoryItems(deps: AiDeps, storyId: string): LoadedItem[] {
  const rows = deps.db.sqlite
    .prepare(
      `${ITEM_SELECT} JOIN story_articles sa ON sa.article_id = a.id
       WHERE sa.story_id = ? AND a.state = 'visible' ORDER BY a.published_at ASC, a.id ASC`,
    )
    .all(storyId) as ItemRow[];
  const d = ownerDefaults(deps);
  return rows.map((r) => toItem(r, d));
}

interface StoryRowRaw {
  id: string;
  short_id: string;
  state: string;
  original_title: string;
  lead_article_id: string | null;
  source_count: number;
  first_published_at: string;
  is_featured: number;
  sensitive_class: string | null;
  election_political: number;
  ai_blocked: number;
  is_breaking_flag: number;
}

export function loadStoryRow(deps: AiDeps, ref: string): StoryRowRaw | undefined {
  return deps.db.sqlite
    .prepare(
      `SELECT id, short_id, state, original_title, lead_article_id, source_count, first_published_at, is_featured,
         sensitive_class, election_political, ai_blocked, is_breaking AS is_breaking_flag FROM stories WHERE id = ? OR short_id = ? LIMIT 1`,
    )
    .get(ref, ref) as StoryRowRaw | undefined;
}

// ------------------------------------------------------------------ core
interface Subject {
  kind: "story" | "article";
  id: string;
  originalTitle: string;
  leadShortId: string;
  facts: StoryFacts;
  items: LoadedItem[];
}

export function inputHash(s: Subject, electionMode: boolean): string {
  const ageOpen = s.facts.now - Date.parse(s.facts.firstPublishedAt) >= 3_600_000;
  const items = s.items
    .map((i) => [
      i.shortId,
      i.title,
      i.excerpt,
      i.aiAllowed,
      i.excerptAllowed,
      i.sensitiveClass,
      i.electionPolitical,
      i.privateText ? sha(i.privateText) : 0,
    ])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return sha(
    JSON.stringify([
      PROMPT_VERSION,
      s.kind,
      electionMode,
      s.facts.sensitiveClass,
      s.facts.electionPolitical,
      s.facts.sourceCount >= 2,
      ageOpen,
      items,
    ]),
  );
}

export interface SetView {
  state: "ok" | "extractive" | "refused" | "reverted";
  reason: string | null;
  summary: string | null;
  headline: string | null;
  why: string | null;
  keyPoints: KeyPoint[];
  synthesis: string[];
  model: string;
  generatedAt: string | null;
  outputIds: string[];
  groundingScore: number | null;
  failedGates: GateId[];
  tags: StoryTags | null;
}

const parseJson = <T>(s: string | null, fallback: T): T => {
  if (!s) return fallback;
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

function viewOf(rows: OutputRow[]): SetView | null {
  const anchor = rows.find((r) => r.kind === "summary");
  if (!anchor) return null;
  const by = (k: string) => rows.find((r) => r.kind === k);
  const state =
    anchor.status === "ok"
      ? "ok"
      : anchor.status === "refused"
        ? "refused"
        : anchor.status === "reverted"
          ? "reverted"
          : "extractive";
  const ok = state === "ok";
  return {
    state,
    reason: ok ? (anchor.refusal_reason ?? null) : (anchor.refusal_reason ?? null),
    summary: ok ? anchor.output_text : null,
    headline: ok ? (by("headline")?.output_text ?? null) : null,
    why: ok ? (by("why")?.output_text ?? null) : null,
    keyPoints: ok ? parseJson<KeyPoint[]>(by("keypoints")?.output_json ?? null, []) : [],
    synthesis: ok
      ? (by("synthesis")?.output_text ?? "")
          .split(/\n{2,}/u)
          .map((p) => p.trim())
          .filter(Boolean)
      : [],
    model: anchor.model,
    generatedAt: anchor.created_at,
    outputIds: rows.map((r) => r.id),
    groundingScore: anchor.grounding_score,
    failedGates: parseJson<GateId[]>(anchor.gates, []),
    tags: ok ? parseJson<StoryTags | null>(by("classification")?.output_json ?? null, null) : null,
  };
}

function readSet(deps: AiDeps, s: Subject, hash: string, model: string): SetView | null {
  return viewOf(findRows(deps, s.kind, s.id, hash, model, PROMPT_VERSION));
}

const inflight = new Map<string, Promise<SetView>>();

function isFlagged(deps: AiDeps, s: Subject): boolean {
  const r = deps.db.sqlite
    .prepare(
      "SELECT 1 AS x FROM ai_outputs WHERE subject_kind = ? AND subject_id = ? AND review_state = 'flagged' LIMIT 1",
    )
    .get(s.kind, s.id);
  return !!r;
}

function writeAnchorOnly(
  deps: AiDeps,
  s: Subject,
  hash: string,
  model: string,
  status: "extractive" | "refused",
  reason: string,
  gates: GateId[],
  extra: Partial<{ usage: LlmResult["usage"]; costUsd: number; latencyMs: number; detail: string[] }> = {},
): void {
  upsertOutput(deps, {
    kind: "summary",
    subjectKind: s.kind,
    subjectId: s.id,
    inputHash: hash,
    model,
    promptVersion: PROMPT_VERSION,
    status,
    refusalReason: reason,
    gates,
    outputJson: extra.detail ? { details: extra.detail } : undefined,
    inputArticleIds: s.items.map((i) => i.articleId),
    usage: extra.usage,
    costUsd: extra.costUsd,
    latencyMs: extra.latencyMs,
  });
}

function writeOk(
  deps: AiDeps,
  s: Subject,
  hash: string,
  model: string,
  out: GenOutput,
  report: OutputGateReport,
  kept: LoadedItem[],
  res: LlmResult | null,
  reason: string | null,
): void {
  const base = {
    subjectKind: s.kind,
    subjectId: s.id,
    inputHash: hash,
    model,
    promptVersion: PROMPT_VERSION,
    status: "ok" as const,
    inputArticleIds: kept.map((i) => i.articleId),
    groundingScore: report.groundingScore,
    gates: [] as GateId[],
  };
  upsertOutput(deps, {
    ...base,
    kind: "summary",
    outputText: out.summary,
    usage: res?.usage,
    costUsd: res?.costUsd,
    latencyMs: res?.latencyMs,
    refusalReason: reason,
  });
  const headline = report.headlineOk && out.headline ? out.headline : null;
  if (s.kind === "story") {
    if (headline) upsertOutput(deps, { ...base, kind: "headline", outputText: headline });
    if (out.why) upsertOutput(deps, { ...base, kind: "why", outputText: out.why });
    if (out.keyPoints.length > 0)
      upsertOutput(deps, { ...base, kind: "keypoints", outputJson: out.keyPoints });
    if (out.synthesis) upsertOutput(deps, { ...base, kind: "synthesis", outputText: out.synthesis });
    if (out.tags) upsertOutput(deps, { ...base, kind: "classification", outputJson: out.tags });
  }
  supersedeOthers(deps, s.kind, s.id, hash, model);
  if (s.kind === "story")
    deps.db.sqlite.prepare("UPDATE stories SET neutral_title = ? WHERE id = ?").run(headline, s.id);
}

const toGen = (g: StoryGen): GenOutput => ({
  headline: g.headline,
  summary: g.summary,
  why: g.why,
  keyPoints: g.keyPoints,
  synthesis: g.synthesis,
  tags: g.tags ?? null,
});

async function runExtractive(
  deps: AiDeps,
  s: Subject,
  hash: string,
  kept: LoadedItem[],
  reason: string | null,
  terms: string[],
): Promise<SetView> {
  const ex = extractiveFor(deps);
  const model = ex.modelFor("fast");
  const wantSynthesis = s.kind === "story" && new Set(kept.map((i) => i.sourceId)).size >= 2;
  const payload =
    s.kind === "story"
      ? { task: "story" as const, items: kept, leadShortId: s.leadShortId, wantSynthesis, wantWhy: false }
      : { task: "article" as const, items: [kept[0] as AiInputItem] as [AiInputItem] };
  const res = await ex.complete({ payload, tier: "fast" });
  const out = toGen(res.data as StoryGen);
  const report = runOutputGates(out, {
    items: kept,
    originalTitle: s.originalTitle,
    contestedTerms: terms,
    mode: "extractive",
    wantSynthesis,
  });
  if (report.ok) writeOk(deps, s, hash, model, out, report, kept, null, reason);
  else writeAnchorOnly(deps, s, hash, model, "extractive", "gate", report.failed, { detail: report.details });
  return readSet(deps, s, hash, model) as SetView;
}

async function runLlm(
  deps: AiDeps,
  s: Subject,
  hash: string,
  kept: LoadedItem[],
  terms: string[],
  priority: LlmPriority,
): Promise<SetView> {
  const primary = providerFor(deps);
  const model = primary.modelFor("fast");
  const local =
    primary instanceof TieredProvider ? primary.isFreeFor({ priority } as LlmRequest) : !!primary.free;
  const g = await generateWithGates({
    call: (req) => callProvider(deps, primary, req),
    kind: s.kind,
    items: kept,
    originalTitle: s.originalTitle,
    leadShortId: s.leadShortId,
    sensitive: !!s.facts.sensitiveClass,
    terms,
    priority,
    salvage: local,
    focus: makeFocus(deps),
    similarity: local ? makeSimilarity(deps) : undefined,
    why: local ? deps.config.ADA_LLM_WHY : true,
    verify: deps.config.ADA_LLM_VERIFY,
    maxMs: deps.config.ADA_LLM_STORY_BUDGET_SEC * 1000,
  });
  if (g.kind === "ok") {
    writeOk(deps, s, hash, g.res.model, g.out, g.report, kept, g.res, null);
    return readSet(deps, s, hash, g.res.model) as SetView;
  }
  if (g.kind === "provider") {
    // deterministic for these inputs: remember it, serve extractive
    writeAnchorOnly(deps, s, hash, model, "extractive", `provider_${g.errKind}`, []);
    return runExtractive(deps, s, hash, kept, "gate", terms);
  }
  if (g.kind === "error") {
    deps.log.warn({ err: g.err, subject: s.id }, "AI provider failed; extractive fallback");
    return runExtractive(
      deps,
      s,
      hash,
      kept,
      g.err.name === "BudgetExceededError" ? "budget" : "error",
      terms,
    );
  }
  writeAnchorOnly(deps, s, hash, model, "extractive", "gate", g.failed, {
    usage: g.res?.usage,
    costUsd: g.res?.costUsd,
    detail: g.details,
  });
  const fallback = await runExtractive(deps, s, hash, kept, "gate", terms);
  return { ...fallback, failedGates: g.failed };
}

export interface CoreOpts {
  /** queue priority of the LLM call (default: normal; on-demand callers pass high) */
  priority?: LlmPriority;
  /** background workers retry LLM outages immediately instead of serving the extractive row for RETRY_AFTER_MS */
  retryErrors?: boolean;
}

async function ensureCore(deps: AiDeps, s: Subject, opts: CoreOpts = {}): Promise<SetView> {
  const electionMode = (deps.isElectionMode ?? defaultIsElectionMode)(deps);
  const hash = inputHash(s, electionMode);
  const key = `${s.kind}:${s.id}:${hash}`;
  const running = inflight.get(key);
  if (running) return running;
  const p = (async () => {
    if (isFlagged(deps, s)) {
      return {
        state: "reverted",
        reason: "reported",
        summary: null,
        headline: null,
        why: null,
        keyPoints: [],
        synthesis: [],
        model: "none",
        generatedAt: null,
        outputIds: [],
        groundingScore: null,
        failedGates: [],
        tags: null,
      } as SetView;
    }
    const primary = providerFor(deps);
    const primaryModel = primary.modelFor("fast");
    const exModel = extractiveFor(deps).modelFor("fast");
    let cached = readSet(deps, s, hash, GATE_MODEL);
    if (!cached) {
      for (const m of primary.cacheModels?.() ?? [primaryModel]) {
        const v = readSet(deps, s, hash, m);
        if (v && (!cached || v.state === "ok")) cached = v;
        if (cached?.state === "ok") break;
      }
    }
    if (cached && cached.state !== "reverted") {
      if (cached.state === "extractive" && primaryModel !== exModel) {
        const ex = readSet(deps, s, hash, exModel);
        if (ex)
          return {
            ...ex,
            reason: cached.reason ?? ex.reason,
            failedGates: cached.failedGates.length ? cached.failedGates : ex.failedGates,
          };
      }
      return cached;
    }
    if (cached) return cached;
    if (isLlm(primary) && !opts.retryErrors) {
      const ex = readSet(deps, s, hash, exModel);
      if (ex && deps.clock.now() - Date.parse(ex.generatedAt ?? "") < RETRY_AFTER_MS) return ex;
    }

    // ---- pre-LLM gates G1-G4 (pure)
    const g1 = gateSource(s.items);
    const pre = g1.verdict.ok
      ? [
          gateTopic(g1.kept, s.facts),
          gateElection(g1.kept, s.facts, electionMode),
          gateEvidence(g1.kept),
        ].find((v) => !v.ok)
      : g1.verdict;
    if (pre) {
      const status = pre.reason === "thin" || pre.reason === "conflict" ? "refused" : "extractive";
      writeAnchorOnly(deps, s, hash, GATE_MODEL, status, pre.reason ?? "gate", [pre.gate], {
        detail: pre.detail ? [pre.detail] : undefined,
      });
      return readSet(deps, s, hash, GATE_MODEL) as SetView;
    }
    const terms = loadContestedTerms();
    return isLlm(primary)
      ? runLlm(deps, s, hash, g1.kept, terms, opts.priority ?? "normal")
      : runExtractive(deps, s, hash, g1.kept, null, terms);
  })();
  inflight.set(key, p);
  try {
    return await p;
  } finally {
    inflight.delete(key);
  }
}

// ------------------------------------------------------------------ public API
function storyAiOf(storyId: string, original: string, v: SetView, provider: string): StoryAi {
  return {
    storyId,
    state: v.state,
    reason: v.reason,
    headline: { text: v.headline ?? original, original, isAi: !!v.headline },
    summary: v.summary,
    why: v.why,
    keyPoints: v.keyPoints,
    synthesis: v.synthesis,
    provider: v.model === EXTRACTIVE_MODEL ? "extractive" : provider,
    model: v.model,
    generatedAt: v.generatedAt,
    outputIds: v.outputIds,
    groundingScore: v.groundingScore,
    failedGates: v.failedGates,
    tags: v.tags,
  };
}

const NONE_VIEW: SetView = {
  state: "extractive",
  reason: null,
  summary: null,
  headline: null,
  why: null,
  keyPoints: [],
  synthesis: [],
  model: "none",
  generatedAt: null,
  outputIds: [],
  groundingScore: null,
  failedGates: [],
  tags: null,
};

/**
 * Gated story AI (ARCHITECTURE section 7), cached by inputHash+model+promptVersion. `onDemand`
 * (detail loaders) bypasses the "at least 2 sources or featured" enrichment threshold.
 */
function storySubject(deps: AiDeps, st: StoryRowRaw, items: LoadedItem[]): Subject {
  const lead = items.find((i) => i.articleId === st.lead_article_id) ?? items[0];
  return {
    kind: "story",
    id: st.id,
    originalTitle: st.original_title,
    leadShortId: lead?.shortId ?? "",
    facts: {
      sensitiveClass: st.sensitive_class as SensitiveClass | null,
      electionPolitical: st.election_political === 1,
      sourceCount: st.source_count,
      firstPublishedAt: st.first_published_at,
      now: deps.clock.now(),
    },
    items,
  };
}

/**
 * Everything a remote worker needs to generate text for one story, or why no model call is needed:
 * `pre` is the first failing pre-LLM gate (G1-G4), `kept` the items that may reach a model.
 */
export function prepareStoryUnit(
  deps: AiDeps,
  ref: string,
): {
  storyId: string;
  shortId: string;
  hash: string;
  originalTitle: string;
  leadShortId: string;
  sensitive: boolean;
  kept: LoadedItem[];
  pre: GateVerdict | null;
} | null {
  const st = loadStoryRow(deps, ref);
  if (st?.state !== "visible" || st.ai_blocked === 1) return null;
  const items = loadStoryItems(deps, st.id);
  if (items.length === 0) return null;
  const s = storySubject(deps, st, items);
  const electionMode = (deps.isElectionMode ?? defaultIsElectionMode)(deps);
  const g1 = gateSource(s.items);
  const pre = g1.verdict.ok
    ? ([
        gateTopic(g1.kept, s.facts),
        gateElection(g1.kept, s.facts, electionMode),
        gateEvidence(g1.kept),
      ].find((v) => !v.ok) ?? null)
    : g1.verdict;
  return {
    storyId: st.id,
    shortId: st.short_id,
    hash: inputHash(s, electionMode),
    originalTitle: s.originalTitle,
    leadShortId: s.leadShortId,
    sensitive: !!s.facts.sensitiveClass,
    kept: g1.kept,
    pre,
  };
}

export async function ensureStoryAi(
  deps: AiDeps,
  storyIdOrShortId: string,
  opts: { onDemand?: boolean } & CoreOpts = {},
): Promise<StoryAi> {
  const st = loadStoryRow(deps, storyIdOrShortId);
  if (st?.state !== "visible") {
    return storyAiOf(storyIdOrShortId, "", { ...NONE_VIEW, reason: "not_found" }, "none");
  }
  const provider = providerFor(deps).name;
  if (st.ai_blocked === 1)
    return storyAiOf(st.id, st.original_title, { ...NONE_VIEW, reason: "blocked" }, provider);
  if (!opts.onDemand && st.source_count < 2 && st.is_featured !== 1)
    return storyAiOf(st.id, st.original_title, { ...NONE_VIEW, reason: "below_threshold" }, provider);
  const items = loadStoryItems(deps, st.id);
  if (items.length === 0)
    return storyAiOf(st.id, st.original_title, { ...NONE_VIEW, reason: "source_policy" }, provider);
  const subject = storySubject(deps, st, items);
  const priority = opts.priority ?? (opts.onDemand ? "high" : st.is_breaking_flag === 1 ? "high" : "normal");
  return storyAiOf(
    st.id,
    st.original_title,
    await ensureCore(deps, subject, { ...opts, priority }),
    provider,
  );
}

/** One article as a gate item (with its language), by id or shortId. */
export function loadArticleItem(deps: AiDeps, ref: string): (LoadedItem & { lang: string }) | undefined {
  const row = deps.db.sqlite
    .prepare(`${ITEM_SELECT} WHERE a.id = ? OR a.short_id = ? LIMIT 1`)
    .get(ref, ref) as (ItemRow & { lang?: string }) | undefined;
  if (!row) return undefined;
  const lang = (
    deps.db.sqlite.prepare("SELECT lang FROM articles WHERE id = ?").get(row.id) as { lang: string }
  ).lang;
  return { ...toItem(row, ownerDefaults(deps)), lang };
}

/** Single-article summary (article pages). Uses private article text only when the source policy allows it. */
export async function ensureArticleAi(deps: AiDeps, articleId: string): Promise<ArticleAi> {
  const row = deps.db.sqlite
    .prepare(`${ITEM_SELECT} WHERE a.id = ? OR a.short_id = ? LIMIT 1`)
    .get(articleId, articleId) as ItemRow | undefined;
  const provider = providerFor(deps).name;
  const none = (reason: string): ArticleAi => ({
    articleId,
    state: "extractive",
    reason,
    summary: null,
    provider,
    model: null,
    generatedAt: null,
    outputIds: [],
  });
  if (!row) return none("not_found");
  const item = toItem(row, ownerDefaults(deps));
  if (item.articleTextForAI && isLlm(providerFor(deps))) {
    try {
      const t = await (deps.fetchPrivate ?? fetchPrivateText)(deps, item.articleId);
      if (t) item.privateText = t;
    } catch (err) {
      deps.log.warn({ err }, "private text unavailable");
    }
  }
  const art = deps.db.sqlite.prepare("SELECT state FROM articles WHERE id = ?").get(item.articleId) as {
    state: string;
  };
  if (art.state !== "visible") return none("not_visible");
  const subject: Subject = {
    kind: "article",
    id: item.articleId,
    originalTitle: item.title,
    leadShortId: item.shortId,
    facts: {
      sensitiveClass: item.sensitiveClass,
      electionPolitical: item.electionPolitical,
      sourceCount: 1,
      firstPublishedAt: item.publishedAt,
      now: deps.clock.now(),
    },
    items: [item],
  };
  const v = await ensureCore(deps, subject);
  return {
    articleId: item.articleId,
    state: v.state,
    reason: v.reason,
    summary: v.summary,
    provider: v.model === EXTRACTIVE_MODEL ? "extractive" : provider,
    model: v.model,
    generatedAt: v.generatedAt,
    outputIds: v.outputIds,
  };
}

export { nowOf };
