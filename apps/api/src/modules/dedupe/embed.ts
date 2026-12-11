import { createHash } from "node:crypto";
import type Database from "better-sqlite3";
import { decodeF16, encodeF16, normalize, vecRegistry } from "./vec";

/**
 * Local multilingual embeddings for dedupe (free: Ollama bge-m3, no key). Vectors live in `article_embeddings`
 * (float16 BLOB + model/dim/content hash). Everything here is optional at runtime: when Ollama is not running the
 * table stays empty and the pair model falls back to its algorithmic weights.
 */
export const EMBED_MODEL_DEFAULT = "bge-m3";
/** Bump to invalidate every stored vector when the text recipe changes. */
export const EMBED_RECIPE = "v1";
export const LEAD_CHARS = 600;

export interface Embedder {
  /** model id stored with every vector (e.g. "bge-m3") */
  readonly model: string;
  /** embed texts; returns unit vectors in input order */
  embed(texts: string[]): Promise<Float32Array[]>;
}

const ensured = new WeakSet<object>();

/** Idempotent. Called lazily by every function here (migration pattern of db/extras.ts without touching it). */
export function ensureDedupeTables(sqlite: Database.Database): void {
  if (ensured.has(sqlite)) return;
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS article_embeddings (
      article_id text PRIMARY KEY NOT NULL,
      model text NOT NULL,
      recipe text NOT NULL,
      dim integer NOT NULL,
      content_hash text NOT NULL,
      vec blob NOT NULL,
      created_at text NOT NULL
    );
    CREATE INDEX IF NOT EXISTS article_embeddings_model_idx ON article_embeddings (model, recipe);
    CREATE TABLE IF NOT EXISTS dedupe_judgments (
      id integer PRIMARY KEY AUTOINCREMENT,
      a_id text NOT NULL,
      b_id text NOT NULL,
      model text NOT NULL,
      prompt text NOT NULL,
      p_model real NOT NULL,
      llm_verdict text,
      reason text,
      raw text,
      vetoed text,
      final text NOT NULL,
      ms integer NOT NULL DEFAULT 0,
      created_at text NOT NULL,
      UNIQUE (a_id, b_id, model, prompt)
    );
    CREATE INDEX IF NOT EXISTS dedupe_judgments_created_idx ON dedupe_judgments (created_at);
    CREATE TABLE IF NOT EXISTS story_merges (
      id integer PRIMARY KEY AUTOINCREMENT,
      kept_id text NOT NULL,
      dropped_id text NOT NULL,
      kind text NOT NULL,
      p real,
      reason text,
      article_ids text NOT NULL,
      pushed_both integer NOT NULL DEFAULT 0,
      actor text,
      created_at text NOT NULL,
      undone_at text
    );
    CREATE INDEX IF NOT EXISTS story_merges_kept_idx ON story_merges (kept_id);
    CREATE INDEX IF NOT EXISTS story_merges_dropped_idx ON story_merges (dropped_id);
  `);
  ensured.add(sqlite);
}

/** The text a vector is computed from: headline + the first 600 characters of the lead. */
export function embedTextOf(a: { title: string; excerpt: string }): string {
  const lead = a.excerpt.replace(/\s+/g, " ").trim().slice(0, LEAD_CHARS);
  return lead ? `${a.title.trim()}\n${lead}` : a.title.trim();
}

export const contentHash = (model: string, text: string): string =>
  createHash("sha256").update(`${model}|${EMBED_RECIPE}|${text}`).digest("hex").slice(0, 32);

// ---------------------------------------------------------------------------------------------------------------
// Embedders

/** Ollama /api/embed (bge-m3 by default). Base URL from OLLAMA_URL / OLLAMA_HOST, default http://127.0.0.1:11434. */
export class OllamaEmbedder implements Embedder {
  readonly model: string;
  private base: string;
  constructor(
    opts: {
      model?: string;
      baseUrl?: string;
      keepAlive?: string;
      timeoutMs?: number;
      truncate?: boolean;
    } = {},
  ) {
    this.model = opts.model ?? process.env.DEDUPE_EMBED_MODEL ?? EMBED_MODEL_DEFAULT;
    const raw = opts.baseUrl ?? process.env.OLLAMA_URL ?? process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
    this.base = (/^https?:\/\//.test(raw) ? raw : `http://${raw}`).replace(/\/$/, "");
    this.keepAlive = opts.keepAlive ?? "2m";
    this.timeoutMs = opts.timeoutMs ?? 60_000;
  }
  private keepAlive: string;
  private timeoutMs: number;

  async embed(texts: string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    const res = await fetch(`${this.base}/api/embed`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model: this.model, input: texts, keep_alive: this.keepAlive, truncate: true }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new Error(`ollama embed ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body = (await res.json()) as { embeddings?: number[][] };
    const e = body.embeddings;
    if (!e || e.length !== texts.length) throw new Error("ollama embed: unexpected response shape");
    return e.map((v) => normalize(Float32Array.from(v)));
  }

  /** Cheap liveness probe: is the server up and is the model present? */
  async available(): Promise<boolean> {
    try {
      const res = await fetch(`${this.base}/api/tags`, { signal: AbortSignal.timeout(1500) });
      if (!res.ok) return false;
      const body = (await res.json()) as { models?: { name: string }[] };
      return (body.models ?? []).some((m) => m.name === this.model || m.name.startsWith(`${this.model}:`));
    } catch {
      return false;
    }
  }
}

/** Deterministic offline embedder for tests: hashed bag of folded words (1 unit vector, `dim` dims). */
export class FakeEmbedder implements Embedder {
  readonly model = "fake-hash";
  constructor(private dim = 256) {}
  async embed(texts: string[]): Promise<Float32Array[]> {
    return texts.map((t) => {
      const v = new Float32Array(this.dim);
      for (const w of t.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
        if (w.length < 2) continue;
        let h = 2166136261;
        for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w.charCodeAt(i), 16777619);
        v[(h >>> 0) % this.dim] = (v[(h >>> 0) % this.dim] as number) + 1;
      }
      return normalize(v);
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Storage

export interface StoredVec {
  id: string;
  vec: Float32Array;
}

export function storeEmbeddings(
  sqlite: Database.Database,
  model: string,
  rows: { id: string; hash: string; vec: Float32Array }[],
  now = new Date().toISOString(),
): void {
  ensureDedupeTables(sqlite);
  const ins = sqlite.prepare(
    `INSERT INTO article_embeddings (article_id, model, recipe, dim, content_hash, vec, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(article_id) DO UPDATE SET model = excluded.model, recipe = excluded.recipe, dim = excluded.dim,
       content_hash = excluded.content_hash, vec = excluded.vec, created_at = excluded.created_at`,
  );
  sqlite.transaction(() => {
    for (const r of rows) ins.run(r.id, model, EMBED_RECIPE, r.vec.length, r.hash, encodeF16(r.vec), now);
  })();
  for (const r of rows) vecRegistry.set(r.id, r.vec);
}

/** Stored vectors of one model/recipe for the given article ids (missing ids are simply absent from the map). */
export function loadEmbeddings(
  sqlite: Database.Database,
  ids: string[],
  model: string,
): Map<string, Float32Array> {
  ensureDedupeTables(sqlite);
  const out = new Map<string, Float32Array>();
  const CH = 400;
  for (let i = 0; i < ids.length; i += CH) {
    const part = ids.slice(i, i + CH);
    const rows = sqlite
      .prepare(
        `SELECT article_id AS id, vec FROM article_embeddings
         WHERE model = ? AND recipe = ? AND article_id IN (${part.map(() => "?").join(",")})`,
      )
      .all(model, EMBED_RECIPE, ...part) as { id: string; vec: Buffer }[];
    for (const r of rows) {
      const v = decodeF16(r.vec);
      out.set(r.id, v);
      vecRegistry.set(r.id, v);
    }
  }
  return out;
}

/** Vectors of every article published since `sinceIso` (used by the clustering window). */
export function loadEmbeddingsSince(
  sqlite: Database.Database,
  sinceIso: string,
  model: string,
): Map<string, Float32Array> {
  ensureDedupeTables(sqlite);
  const rows = sqlite
    .prepare(
      `SELECT e.article_id AS id, e.vec FROM article_embeddings e JOIN articles a ON a.id = e.article_id
       WHERE e.model = ? AND e.recipe = ? AND a.published_at >= ?`,
    )
    .all(model, EMBED_RECIPE, sinceIso) as { id: string; vec: Buffer }[];
  const out = new Map<string, Float32Array>();
  for (const r of rows) out.set(r.id, decodeF16(r.vec));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Incremental embedding + backfill

export interface EmbedStats {
  considered: number;
  embedded: number;
  cached: number;
  failed: number;
  ms: number;
}

interface ToEmbed {
  id: string;
  title: string;
  excerpt: string;
  hash?: string;
}

/** Run `fn` over `items` with at most `n` in flight. */
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      await fn(items[i] as T);
    }
  });
  await Promise.all(workers);
}

/**
 * Embed the articles that have no vector yet (or whose title/lead changed): visible articles, newest first,
 * `limit` per call. Batches of `batch` texts with `concurrency` requests in flight. Never throws: a down Ollama
 * counts as `failed` and the next tick retries.
 */
export async function embedPending(
  sqlite: Database.Database,
  embedder: Embedder,
  opts: {
    limit?: number;
    batch?: number;
    concurrency?: number;
    sinceIso?: string;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<EmbedStats> {
  const t0 = performance.now();
  ensureDedupeTables(sqlite);
  const limit = opts.limit ?? 400;
  const rows = sqlite
    .prepare(
      `SELECT a.id, a.title, a.excerpt, e.content_hash AS h
       FROM articles a LEFT JOIN article_embeddings e ON e.article_id = a.id AND e.model = ? AND e.recipe = ?
       WHERE a.state = 'visible' AND a.published_at >= ? AND e.article_id IS NULL
       ORDER BY a.published_at DESC LIMIT ?`,
    )
    .all(embedder.model, EMBED_RECIPE, opts.sinceIso ?? "0000", limit) as (ToEmbed & { h: string | null })[];
  // stale vectors (publisher edited the headline/lead) are refreshed by hash comparison in a second, cheaper query
  const stale = sqlite
    .prepare(
      `SELECT a.id, a.title, a.excerpt, e.content_hash AS h
       FROM articles a JOIN article_embeddings e ON e.article_id = a.id AND e.model = ? AND e.recipe = ?
       WHERE a.state = 'visible' AND a.updated_at >= e.created_at LIMIT 200`,
    )
    .all(embedder.model, EMBED_RECIPE) as (ToEmbed & { h: string | null })[];
  const todo: ToEmbed[] = [...rows];
  let cached = 0;
  for (const s of stale) {
    const hash = contentHash(embedder.model, embedTextOf(s));
    if (hash !== s.h) todo.push(s);
    else cached++;
  }
  const stats: EmbedStats = { considered: todo.length, embedded: 0, cached, failed: 0, ms: 0 };
  const batch = opts.batch ?? 16;
  const chunks: ToEmbed[][] = [];
  for (let i = 0; i < todo.length; i += batch) chunks.push(todo.slice(i, i + batch));
  let done = 0;
  await pool(chunks, opts.concurrency ?? 4, async (chunk) => {
    const texts = chunk.map(embedTextOf);
    try {
      const vecs = await embedder.embed(texts);
      storeEmbeddings(
        sqlite,
        embedder.model,
        chunk.map((c, i) => ({
          id: c.id,
          hash: contentHash(embedder.model, texts[i] as string),
          vec: vecs[i] as Float32Array,
        })),
      );
      stats.embedded += chunk.length;
    } catch {
      stats.failed += chunk.length;
    }
    done += chunk.length;
    opts.onProgress?.(done, todo.length);
  });
  stats.ms = Math.round(performance.now() - t0);
  return stats;
}

/** Repeat embedPending until nothing is left (or only failures remain). Used by the backfill command. */
export async function backfillEmbeddings(
  sqlite: Database.Database,
  embedder: Embedder,
  opts: { sinceIso?: string; chunk?: number; onProgress?: (embeddedSoFar: number) => void } = {},
): Promise<EmbedStats> {
  const total: EmbedStats = { considered: 0, embedded: 0, cached: 0, failed: 0, ms: 0 };
  for (;;) {
    const s = await embedPending(sqlite, embedder, {
      limit: opts.chunk ?? 800,
      ...(opts.sinceIso ? { sinceIso: opts.sinceIso } : {}),
    });
    total.considered += s.considered;
    total.embedded += s.embedded;
    total.failed += s.failed;
    total.cached = s.cached;
    total.ms += s.ms;
    opts.onProgress?.(total.embedded);
    if (s.embedded === 0 || s.failed > 0) break;
  }
  return total;
}
