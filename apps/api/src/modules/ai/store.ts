import { newId, nowIso } from "../../db/util";
import { logModeration as adminLogModeration } from "../admin/settings";
import type { Deps } from "../content/types";
import type { GateId, LlmUsage } from "./types";

export const SUPERSEDED = "superseded";

export const nowOf = (deps: Deps): string => nowIso(deps.clock.now());
/** UTC civil day for the budget table. */
export const dayOf = (deps: Deps): string => nowOf(deps).slice(0, 10);

export interface OutputRowIn {
  kind: string;
  subjectKind: "story" | "article" | "digest" | "ask";
  subjectId: string;
  inputHash: string;
  model: string;
  promptVersion: string;
  status: "ok" | "extractive" | "refused" | "failed" | "reverted";
  lang?: string;
  outputText?: string | null;
  outputJson?: unknown;
  inputArticleIds?: string[];
  usage?: LlmUsage;
  costUsd?: number;
  groundingScore?: number | null;
  gates?: GateId[] | string[];
  refusalReason?: string | null;
  latencyMs?: number | null;
}

export interface OutputRow {
  id: string;
  kind: string;
  subject_kind: string;
  subject_id: string;
  input_hash: string;
  model: string;
  prompt_version: string;
  status: string;
  lang: string;
  output_text: string | null;
  output_json: string | null;
  input_article_ids: string | null;
  grounding_score: number | null;
  gates: string | null;
  refusal_reason: string | null;
  review_state: string;
  report_count: number;
  created_at: string;
}

const j = (v: unknown): string | null => (v === undefined || v === null ? null : JSON.stringify(v));

/** Insert or refresh the cache row; the newest write wins (feeds read the latest ok row). */
export function upsertOutput(deps: Deps, o: OutputRowIn): string {
  const now = nowOf(deps);
  const id = newId(deps.clock.now());
  const u = o.usage;
  deps.db.sqlite
    .prepare(
      `INSERT INTO ai_outputs (id, kind, subject_kind, subject_id, input_hash, model, prompt_version, status, lang,
         output_text, output_json, input_article_ids, tokens_in, tokens_out, cache_read_tokens, cost_usd,
         grounding_score, gates, refusal_reason, review_state, report_count, latency_ms, created_at, updated_at)
       VALUES (@id, @kind, @subject_kind, @subject_id, @input_hash, @model, @prompt_version, @status, @lang,
         @output_text, @output_json, @input_article_ids, @tokens_in, @tokens_out, @cache_read_tokens, @cost_usd,
         @grounding_score, @gates, @refusal_reason, 'none', 0, @latency_ms, @now, @now)
       ON CONFLICT(kind, subject_kind, subject_id, input_hash, model, prompt_version) DO UPDATE SET
         status = excluded.status, lang = excluded.lang, output_text = excluded.output_text,
         output_json = excluded.output_json, input_article_ids = excluded.input_article_ids,
         tokens_in = excluded.tokens_in, tokens_out = excluded.tokens_out,
         cache_read_tokens = excluded.cache_read_tokens, cost_usd = excluded.cost_usd,
         grounding_score = excluded.grounding_score, gates = excluded.gates,
         refusal_reason = excluded.refusal_reason, latency_ms = excluded.latency_ms,
         created_at = excluded.created_at, updated_at = excluded.updated_at`,
    )
    .run({
      id,
      kind: o.kind,
      subject_kind: o.subjectKind,
      subject_id: o.subjectId,
      input_hash: o.inputHash,
      model: o.model,
      prompt_version: o.promptVersion,
      status: o.status,
      lang: o.lang ?? "tr",
      output_text: o.outputText ?? null,
      output_json: j(o.outputJson),
      input_article_ids: j(o.inputArticleIds),
      tokens_in: u?.tokensIn ?? 0,
      tokens_out: u?.tokensOut ?? 0,
      cache_read_tokens: u?.cacheReadTokens ?? 0,
      cost_usd: o.costUsd ?? 0,
      grounding_score: o.groundingScore ?? null,
      gates: j(o.gates ?? []),
      refusal_reason: o.refusalReason ?? null,
      latency_ms: o.latencyMs ?? null,
      now,
    });
  return id;
}

/** Rows of one (subject, hash, model, promptVersion) set, excluding superseded ones. */
export function findRows(
  deps: Deps,
  subjectKind: string,
  subjectId: string,
  inputHash: string,
  model: string,
  promptVersion: string,
): OutputRow[] {
  return deps.db.sqlite
    .prepare(
      `SELECT * FROM ai_outputs WHERE subject_kind = ? AND subject_id = ? AND input_hash = ? AND model = ?
         AND prompt_version = ? AND COALESCE(refusal_reason, '') <> ? ORDER BY created_at ASC`,
    )
    .all(subjectKind, subjectId, inputHash, model, promptVersion, SUPERSEDED) as OutputRow[];
}

/** After a new ok set is written, older ok rows of other hashes/models stop being served. */
export function supersedeOthers(
  deps: Deps,
  subjectKind: string,
  subjectId: string,
  keepHash: string,
  keepModel: string,
): void {
  deps.db.sqlite
    .prepare(
      `UPDATE ai_outputs SET status = 'extractive', refusal_reason = ?, updated_at = ?
       WHERE subject_kind = ? AND subject_id = ? AND status = 'ok' AND NOT (input_hash = ? AND model = ?)`,
    )
    .run(SUPERSEDED, nowOf(deps), subjectKind, subjectId, keepHash, keepModel);
}

export function recordUsage(deps: Deps, model: string, usage: LlmUsage, costUsd: number): void {
  const now = nowOf(deps);
  deps.db.sqlite
    .prepare(
      `INSERT INTO ai_usage_daily (day, model, calls, tokens_in, tokens_out, cost_usd, updated_at)
       VALUES (?, ?, 1, ?, ?, ?, ?)
       ON CONFLICT(day, model) DO UPDATE SET calls = calls + 1, tokens_in = tokens_in + excluded.tokens_in,
         tokens_out = tokens_out + excluded.tokens_out, cost_usd = cost_usd + excluded.cost_usd,
         updated_at = excluded.updated_at`,
    )
    .run(dayOf(deps), model, usage.tokensIn, usage.tokensOut, costUsd, now);
}

export function spentToday(deps: Deps): number {
  const r = deps.db.sqlite
    .prepare("SELECT COALESCE(SUM(cost_usd), 0) AS s FROM ai_usage_daily WHERE day = ?")
    .get(dayOf(deps)) as {
    s: number;
  };
  return r.s;
}

export function budgetLeft(deps: Deps): number {
  return deps.config.ADA_AI_DAILY_BUDGET_USD - spentToday(deps);
}

/** moderation_log writer: delegates to the admin module's leaf `logModeration` (seq-numbered, append-only). */
export function logModeration(
  deps: Deps,
  e: {
    actor: string;
    action: string;
    subjectKind: string;
    subjectId?: string;
    reason?: string;
    detail?: unknown;
  },
): void {
  adminLogModeration(deps, e);
}
