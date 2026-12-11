import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { createdAt, json, pk, updatedAt } from "./_helpers";

export const AI_KINDS = [
  "headline",
  "summary",
  "why",
  "keypoints",
  "synthesis",
  "translation",
  "digest_script",
  "ask",
  "classification",
  "article_body",
] as const;

/**
 * Cache + audit of every model output. Unique on (kind, subject, inputHash, model, promptVersion):
 * regenerating with identical inputs is a cache hit and costs nothing. `status` records the gate
 * outcome; `gates` lists failed gates (CONTENT-POLICY §5); text shown to users always comes from a
 * row with status 'ok' (or an extractive fallback computed without the model).
 */
export const aiOutputs = sqliteTable(
  "ai_outputs",
  {
    id: pk(),
    kind: text("kind").notNull(),
    /** story | article | digest | ask */
    subjectKind: text("subject_kind").notNull(),
    subjectId: text("subject_id").notNull(),
    inputHash: text("input_hash").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    /** pending | ok | extractive | refused | failed | reverted */
    status: text("status").notNull(),
    lang: text("lang").notNull().default("tr"),
    outputText: text("output_text"),
    outputJson: json<unknown>("output_json"),
    /** Source article ids the output was grounded on (evidence). */
    inputArticleIds: json<string[]>("input_article_ids"),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    /** 0..1 share of numbers/names/dates found in inputs (folded comparison). */
    groundingScore: real("grounding_score"),
    gates: json<string[]>("gates"),
    refusalReason: text("refusal_reason"),
    /** none | flagged | approved | rejected */
    reviewState: text("review_state").notNull().default("none"),
    reportCount: integer("report_count").notNull().default(0),
    latencyMs: integer("latency_ms"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("ai_outputs_cache_idx").on(
      t.kind,
      t.subjectKind,
      t.subjectId,
      t.inputHash,
      t.model,
      t.promptVersion,
    ),
    index("ai_outputs_subject_idx").on(t.subjectKind, t.subjectId, t.kind),
    index("ai_outputs_review_idx").on(t.reviewState, t.createdAt),
  ],
);

/** Daily spend per model for the budget guard (ADA_AI_DAILY_BUDGET_USD). `day` is a UTC YYYY-MM-DD. */
export const aiUsageDaily = sqliteTable(
  "ai_usage_daily",
  {
    day: text("day").notNull(),
    model: text("model").notNull(),
    calls: integer("calls").notNull().default(0),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    costUsd: real("cost_usd").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("ai_usage_daily_idx").on(t.day, t.model)],
);

export const digests = sqliteTable(
  "digests",
  {
    id: pk(),
    /** KKTC civil date (YYYY-MM-DD). */
    date: text("date").notNull(),
    /** morning | evening */
    edition: text("edition").notNull(),
    /** draft | published | withdrawn */
    state: text("state").notNull().default("draft"),
    title: text("title").notNull(),
    script: text("script").notNull().default(""),
    aiOutputId: text("ai_output_id"),
    items: json<{ storyShortId: string; headline: string; line: string }[]>("items").notNull(),
    whatsappText: text("whatsapp_text").notNull().default(""),
    publishedAt: text("published_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("digests_date_edition_idx").on(t.date, t.edition)],
);
