import { z } from "zod";

/** Treat empty strings (as in a copied .env.example) as "unset". */
const opt = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const bool = (def: boolean) => z.preprocess((v) => (v === "" ? undefined : v), z.stringbool().default(def));

export const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(0).max(65535).default(4000),
  HOST: z.string().default("127.0.0.1"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  ADA_PUBLIC_URL: z.url().default("http://localhost:3000"),
  ADA_API_URL: z.url().default("http://127.0.0.1:4000"),
  ADA_DB_PATH: z.string().min(1).default("./data/ada.db"),
  ADA_ADMIN_TOKEN: opt(z.string().min(16)),
  ADA_IMAGE_SECRET: opt(z.string().min(16)),
  ADA_DRY_RUN_SOCIAL: bool(true),
  ADA_ELECTION_MODE: bool(false),
  ADA_INGEST_ENABLED: bool(true),
  ADA_INGEST_ON_BOOT: bool(false),
  /** Development only: an empty database is filled with the demo dataset on boot (skipped when ingesting on boot). */
  ADA_SEED_DEMO_ON_EMPTY: bool(true),
  /** Per-IP requests per minute (the web server's SSR fetches count against its own IP unless X-Forwarded-For is forwarded). */
  ADA_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(10).default(600),
  ADA_OUTBOUND_REL: z.string().min(1).default("noopener"),
  ADA_INDEXNOW_KEY: opt(z.string().min(8)),

  ANTHROPIC_API_KEY: opt(z.string()),
  ADA_AI_MODEL_FAST: z.string().default("claude-haiku-5-5"),
  ADA_AI_MODEL_SMART: z.string().default("claude-sonnet-5-5"),
  ADA_AI_DAILY_BUDGET_USD: z.coerce.number().nonnegative().default(2),

  /**
   * Free local / OpenAI-compatible LLM (docs/LOCAL-AI.md). `auto` = Anthropic for high-priority items when a key
   * exists, otherwise the local server, otherwise the extractive provider (no key, no server needed).
   */
  ADA_LLM_PROVIDER: z.enum(["auto", "local", "anthropic", "extractive"]).default("auto"),
  /** Ollama (default http://127.0.0.1:11434) or any OpenAI-compatible server (LM Studio, llama.cpp, vLLM, hosted). */
  ADA_LLM_BASE_URL: z.string().min(1).default("http://127.0.0.1:11434"),
  /** `ollama` = native /api/chat (schema-constrained, thinking off); `openai` = /v1/chat/completions. */
  ADA_LLM_API: z.enum(["ollama", "openai"]).default("ollama"),
  /** Optional bearer for hosted OpenAI-compatible endpoints; never required for Ollama. */
  ADA_LLM_API_KEY: opt(z.string()),
  ADA_LLM_MODEL: z.string().min(1).default("qwen3:8b"),
  /** Small model used when the main one keeps failing or the queue is deep. Empty = none. */
  ADA_LLM_MODEL_FAST: opt(z.string()),
  ADA_LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).default(180_000),
  ADA_LLM_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
  ADA_LLM_TEMPERATURE: z.coerce.number().min(0).max(1).default(0.2),
  ADA_LLM_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(1),
  ADA_LLM_KEEP_ALIVE: z.string().default("30m"),
  /** Inference seconds the backlog worker may use per clock hour (leaves the machine room for the rest). */
  ADA_LLM_HOURLY_BUDGET_SEC: z.coerce.number().int().min(0).default(2700),
  /** Second-pass checker: `why` = only "why it matters" texts, `all` = summary and why, `off`. */
  ADA_LLM_VERIFY: z.enum(["off", "why", "all"]).default("why"),
  /** ask the local model for the multi-source "why it matters" line (Claude always does) */
  ADA_LLM_WHY: bool(true),
  /** per story: no new repair / retry call is started after this many seconds of model time */
  ADA_LLM_STORY_BUDGET_SEC: z.coerce.number().int().min(30).default(240),
  /**
   * Topic focus: embeddings (local bge-m3, free) split a cluster that mixes unrelated events (a football match and a
   * jazz festival) and only the dominant group goes to the model. Fails open: no embedder = no filtering.
   */
  ADA_LLM_COHERENCE: bool(true),
  ADA_LLM_EMBED_MODEL: z.string().min(1).default("bge-m3"),
  ADA_LLM_COHERENCE_MIN: z.coerce.number().min(0.3).max(0.9).default(0.6),
  /** Background enrichment of the story backlog (breaking first, then newest). */
  ADA_LLM_BACKLOG: bool(true),
  ADA_LLM_BACKLOG_MAX_AGE_DAYS: z.coerce.number().int().min(1).default(7),
  /**
   * OWNER DEFAULT (docs/DEVIATIONS.md): AI is ON for catalog sources whose policy allows excerpts and have no
   * reservation (robots/TDM/Content-Signal/noai, link-only, takedown). Reversible in admin (settings `ai.defaultOn`).
   */
  ADA_AI_DEFAULT_ON: bool(true),

  META_APP_ID: opt(z.string()),
  META_APP_SECRET: opt(z.string()),
  META_PAGE_ID: opt(z.string()),
  META_PAGE_ACCESS_TOKEN: opt(z.string()),
  META_IG_USER_ID: opt(z.string()),

  WHATSAPP_PHONE_NUMBER_ID: opt(z.string()),
  WHATSAPP_ACCESS_TOKEN: opt(z.string()),
  WHATSAPP_VERIFY_TOKEN: opt(z.string()),
  WHATSAPP_BUSINESS_ACCOUNT_ID: opt(z.string()),

  /** Accounts (docs/GROWTH.md). All optional: without them email codes go to the dev console (never in production). */
  ADA_SMTP_URL: opt(z.string().min(8)),
  ADA_MAIL_FROM: z.string().min(3).default("Ada <no-reply@adahaber.example>"),
  /** Comma-separated OAuth client ids; the provider stays disabled until set (env or admin setting accounts.<p>.clientids). */
  ADA_APPLE_CLIENT_IDS: opt(z.string()),
  ADA_GOOGLE_CLIENT_IDS: opt(z.string()),
  /** WebAuthn relying party id (default: host of ADA_PUBLIC_URL) and extra allowed origins (comma-separated). */
  ADA_WEBAUTHN_RP_ID: opt(z.string()),
  ADA_WEBAUTHN_ORIGINS: opt(z.string()),
  /** HMAC secret for email hashes and codes; generated and kept in the database when unset. */
  ADA_AUTH_PEPPER: opt(z.string().min(16)),

  EXPO_ACCESS_TOKEN: opt(z.string()),
  VAPID_PUBLIC_KEY: opt(z.string()),
  VAPID_PRIVATE_KEY: opt(z.string()),
  VAPID_SUBJECT: z.string().default("mailto:push@adahaber.example"),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
