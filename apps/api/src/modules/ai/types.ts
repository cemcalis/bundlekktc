import type { AiState, KeyPoint } from "@ada/shared";
import type { ElectionModeFn } from "../content/election";
import type { Deps } from "../content/types";

/** One headline + excerpt (+ optional private text) handed to a model. Nothing else ever is. */
export interface AiInputItem {
  articleId: string;
  shortId: string;
  sourceId: string;
  sourceName: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  /** Private model input, only when `articleTextForAI`; never persisted. */
  privateText?: string;
}

export type LlmTier = "fast" | "smart";

export interface StoryGenPayload {
  task: "story";
  items: AiInputItem[];
  leadShortId: string;
  wantSynthesis: boolean;
  wantWhy: boolean;
  /** Set on the single regeneration after a G6/G7 failure. */
  retryNote?: string;
  /**
   * Targeted rewrite of single texts that failed a gate (copied run, loaded word, missing attribution) instead of a
   * full regeneration. Local providers only; the result is `{ texts: [{ field, text }] }`.
   */
  /** Regenerate just the multi-source synthesis (local providers). Result: `{ synthesis }`. */
  only?: "synthesis";
  /** Entailment pass (local providers): yes/no per claim against the sources. Result: `{ results: [{ id, supported, unsupported }] }`. */
  entail?: { claims: { id: number; text: string }[] };
  repair?: { texts: { field: string; text: string; problems: string[] }[] };
}
export interface ArticleGenPayload {
  task: "article";
  items: [AiInputItem];
  retryNote?: string;
}
export interface DigestGenPayload {
  task: "digest";
  date: string;
  edition: "morning" | "evening";
  stories: { shortId: string; headline: string; summary: string; sourceNames: string[] }[];
}
export interface AskGenPayload {
  task: "ask";
  question: string;
  locale: "tr" | "en";
  stories: {
    shortId: string;
    headline: string;
    items: { sourceName: string; title: string; excerpt: string; publishedAt: string }[];
  }[];
}
export interface TranslateGenPayload {
  task: "translate";
  headline: string;
  excerpt: string;
  /** article language (tr, en, ...) */
  sourceLang?: string;
  /** UI language the text is translated into */
  target?: "tr" | "en";
}
export type LlmPayload =
  | StoryGenPayload
  | ArticleGenPayload
  | DigestGenPayload
  | AskGenPayload
  | TranslateGenPayload;

/** high = reader waiting / breaking, normal = scheduled enrichment, low = backlog. */
export type LlmPriority = "high" | "normal" | "low";

export interface LlmRequest {
  payload: LlmPayload;
  tier: LlmTier;
  maxTokens?: number;
  priority?: LlmPriority;
  /** Prefer the small fallback model (queue pressure). Providers without one ignore it. */
  small?: boolean;
}
export interface LlmUsage {
  tokensIn: number;
  tokensOut: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}
/** Inference details of local providers (bench, admin status); absent for Claude. */
export interface LlmMeta {
  calls: number;
  /** generated tokens per second over the generation phase */
  tokPerSec: number | null;
  promptMs: number;
  genMs: number;
  loadMs: number;
  /** second-pass checker outcome: fields judged unsupported, and whether `why` was dropped */
  verify?: { ran: boolean; unsupported: { field: string; text: string }[]; droppedWhy: boolean };
  /** the model produced no usable output for this field set after internal repair attempts */
  repaired?: string[];
}
export interface LlmResult {
  /** Parsed JSON (task-specific shape, see prompts.ts schemas). */
  data: unknown;
  meta?: LlmMeta;
  usage: LlmUsage;
  costUsd: number;
  model: string;
  latencyMs: number;
}

/** ARCHITECTURE section 6. */
export interface LlmProvider {
  readonly name: string;
  /** Free providers (local models) are exempt from the USD budget guard. */
  readonly free?: boolean;
  /** Model id recorded in ai_outputs.model for a given tier. */
  modelFor(tier: LlmTier): string;
  /** Every model id whose cached outputs this provider may serve (default: modelFor("fast")). */
  cacheModels?(): string[];
  complete(req: LlmRequest): Promise<LlmResult>;
}

/** Topic / category / entity tags. Every entity must be traceable to the source text (gate G5). */
export interface StoryTags {
  category: string | null;
  topics: string[];
  entities: string[];
}

export interface StoryGen {
  headline: string | null;
  summary: string;
  why: string | null;
  keyPoints: { text: string; evidence: string[] }[];
  synthesis: string | null;
  tags?: StoryTags | null;
}
export interface DigestGen {
  lines: { shortId: string; line: string }[];
}
export interface AskGen {
  answer: string;
  cited: string[];
  refuse: boolean;
}
export interface TranslateGen {
  headline: string;
  excerpt: string;
}

/** Dependencies of the ai module: base Deps plus injectable provider / election probe (tests). */
export interface AiDeps extends Deps {
  provider?: LlmProvider;
  /** Used for the extractive path and as the model-failure fallback. */
  extractive?: LlmProvider;
  isElectionMode?: ElectionModeFn;
  fetchPrivate?: (deps: Deps, articleId: string) => Promise<string | null>;
  /** Embedding model for the topic focus (tests inject a fake; null disables). Default: local bge-m3 via Ollama. */
  embedder?: import("../dedupe/embed").Embedder | null;
}

export type GateId =
  | "source"
  | "sensitive"
  | "election"
  | "evidence"
  | "grounding"
  | "overlap"
  | "size"
  | "neutrality"
  | "attribution"
  | "language"
  | "repetition"
  | "verify";

export interface StoryAi {
  storyId: string;
  state: AiState;
  /** thin | conflict | sensitive | election | source_policy | gate | reported | budget | error */
  reason: string | null;
  headline: { text: string; original: string; isAi: boolean };
  summary: string | null;
  why: string | null;
  keyPoints: KeyPoint[];
  synthesis: string[];
  provider: string;
  model: string | null;
  generatedAt: string | null;
  outputIds: string[];
  groundingScore: number | null;
  failedGates: GateId[];
  tags: StoryTags | null;
}

export interface ArticleAi {
  articleId: string;
  state: AiState;
  reason: string | null;
  summary: string | null;
  provider: string;
  model: string | null;
  generatedAt: string | null;
  outputIds: string[];
}
