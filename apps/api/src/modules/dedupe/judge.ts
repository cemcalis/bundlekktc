import type Database from "better-sqlite3";
import { ensureDedupeTables } from "./embed";
import type { PairDecision } from "./model";

/**
 * LLM judge for borderline pairs only. A small local model (Ollama) reads both headlines + leads and answers strict
 * JSON {same_event: true | false | "development", reason}. Its answer never stands alone: deterministic vetoes
 * (different numbers / places / dates / people / recurring-format slot / time window) are applied AFTER the judge,
 * every decision is stored in `dedupe_judgments` for audit, and results are cached per (pair, model, prompt version).
 * Without Ollama nothing here runs and the pair model decides alone.
 */
export const JUDGE_PROMPT_VERSION = "j2";
/** Judge only pairs whose model probability falls in this band (below: clearly different, above: clearly same). */
export const JUDGE_BAND = { lo: 0.35, hi: 0.85 } as const;
/** Minimum embedding cosine for a same-language pair to be worth a judge call (saves most of the calls). */
export const JUDGE_MIN_EMB = 0.62;

export type LlmVerdict = "same" | "development" | "different";
export type FinalVerdict = LlmVerdict;

export interface JudgeSide {
  id: string;
  title: string;
  excerpt: string;
  at: string;
  source?: string;
}

export interface JudgeAnswer {
  verdict: LlmVerdict | null;
  reason: string;
  raw: string;
}

/** Anything that turns a prompt into text: Ollama in production, a stub in tests. */
export interface JudgeClient {
  readonly model: string;
  complete(system: string, user: string): Promise<string>;
}

const SYSTEM = `You are a strict news deduplication judge for a Turkish news aggregator. You get two news items (A and B), each with a headline, a short lead and a publish time. They may be in Turkish or English.
Decide the relation of B to A:
- "true": A and B report the SAME single news event (same actors, same action, same place, same moment), only worded differently, from a different outlet, in another language, or with a different level of detail.
- "development": B reports a LATER step of the same ongoing story that A reported (new arrests after an incident, an official reaction, a ruling, a new figure for the same incident, a follow-up statement), so B belongs on A's timeline but is not the same moment.
- "false": different events, even if the topic, the people or the place overlap (another day, another match, another victim, another province, another statement, a background or explainer piece, a recurring format such as weather, prices, pharmacy duty, horoscopes, live-match listings).
Rules: the HEADLINES decide. The lead is only context and sometimes belongs to a different article (a feed mix-up): if the two headlines announce different events, actors or actions, answer false even when the leads match. Different numbers, places, dates or named people usually mean "false". Judge only from the given texts; do not use outside knowledge. Answer with JSON only: {"same_event": true | false | "development", "reason": "<one short sentence in English>"}`;

const clip = (s: string, n: number) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n)}...` : t;
};

export function judgePrompt(a: JudgeSide, b: JudgeSide): { system: string; user: string } {
  const side = (k: string, x: JudgeSide) =>
    `${k}${x.source ? ` (${x.source})` : ""} [${x.at.slice(0, 16).replace("T", " ")} UTC]\nHeadline: ${clip(x.title, 220)}\nLead: ${clip(x.excerpt, 420) || "(none)"}`;
  return { system: SYSTEM, user: `${side("A", a)}\n\n${side("B", b)}\n\nJSON:` };
}

/** Parse the model output into a verdict. Tolerates fences and the strings "true"/"yes"/"same". */
export function parseJudge(raw: string): JudgeAnswer {
  const text = raw.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return { verdict: null, reason: "", raw };
  try {
    const j = JSON.parse(m[0]) as { same_event?: unknown; reason?: unknown };
    const v = j.same_event;
    let verdict: LlmVerdict | null = null;
    if (v === true || (typeof v === "string" && /^(true|yes|same)$/i.test(v.trim()))) verdict = "same";
    else if (v === false || (typeof v === "string" && /^(false|no|different)$/i.test(v.trim())))
      verdict = "different";
    else if (typeof v === "string" && /^development$/i.test(v.trim())) verdict = "development";
    return { verdict, reason: typeof j.reason === "string" ? j.reason.slice(0, 300) : "", raw };
  } catch {
    return { verdict: null, reason: "", raw };
  }
}

/** Ollama /api/chat with a JSON schema, thinking off, temperature 0, small keep_alive (be polite to other jobs). */
export class OllamaJudge implements JudgeClient {
  readonly model: string;
  private base: string;
  constructor(
    opts: { model?: string; baseUrl?: string; keepAlive?: string; timeoutMs?: number; numCtx?: number } = {},
  ) {
    this.model = opts.model ?? process.env.DEDUPE_JUDGE_MODEL ?? "qwen3:8b";
    const raw = opts.baseUrl ?? process.env.OLLAMA_URL ?? process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434";
    this.base = (/^https?:\/\//.test(raw) ? raw : `http://${raw}`).replace(/\/$/, "");
    this.keepAlive = opts.keepAlive ?? "30s";
    this.timeoutMs = opts.timeoutMs ?? 150_000;
    this.numCtx = opts.numCtx ?? 6144; // same as the local-ai agent: a different num_ctx would reload the runner
  }
  private keepAlive: string;
  private timeoutMs: number;
  private numCtx: number;

  async complete(system: string, user: string): Promise<string> {
    const res = await fetch(`${this.base}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        think: false,
        keep_alive: this.keepAlive,
        format: {
          type: "object",
          properties: {
            same_event: { enum: [true, false, "development"] },
            reason: { type: "string" },
          },
          required: ["same_event", "reason"],
        },
        options: { temperature: 0, num_predict: 120, num_ctx: this.numCtx },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) throw new Error(`ollama chat ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const body = (await res.json()) as { message?: { content?: string } };
    return body.message?.content ?? "";
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Vetoes (applied AFTER the judge)

/**
 * Deterministic facts that overrule the judge. Returns the final verdict and, when the judge was overruled, why.
 * - "same" needs every count, place, date and person to agree; a conflict downgrades it to "different" (a count
 *   conflict on the same unit may still be a "development": the story moved on, handled by the judge's own answer).
 * - "development" tolerates different figures (a toll rising is the point) but never another place, date, recurring slot,
 *   person set or a gap beyond the window.
 */
export const JUDGE_POLICY = {
  /** A judged "development" links a story only with strong corroboration (calibrated: it leaks false merges otherwise). */
  dev: { minP: 0.5, minEmb: 0.72, minEntShared: 1, maxDtHours: 24 },
  /** The "different people" veto stands down when the embeddings agree this strongly (names were only worded differently). */
  peopleVetoUnderEmb: 0.8,
} as const;

export function applyVetoes(
  llm: LlmVerdict,
  d: Pick<PairDecision, "f" | "rule"> & { p?: number },
  policy: typeof JUDGE_POLICY = JUDGE_POLICY,
): { final: FinalVerdict; vetoed: string | null } {
  if (llm === "different") return { final: "different", vetoed: null };
  const f = d.f;
  const hard = (why: string) => ({ final: "different" as const, vetoed: why });
  if (f.dtHours > 48) return hard("window");
  if (f.placeConf) return hard("place");
  if (f.dateConf) return hard("date");
  if (f.seriesConf || (f.seriesSame && f.dtHours > 10)) return hard("series");
  if (f.entConf && f.entConfW >= 0.6 && (f.embCos === null || f.embCos < policy.peopleVetoUnderEmb))
    return hard("people");
  if (!f.langSame && (f.embCos === null || f.embCos < 0.6)) return hard("language");
  if (f.classConf && f.classShared.length === 0 && f.entSharedW < 0.3) return hard("event-class");
  if (llm === "development") {
    const g = policy.dev;
    const ok =
      (d.p ?? 1) >= g.minP &&
      f.embCos !== null &&
      f.embCos >= g.minEmb &&
      f.entShared >= g.minEntShared &&
      f.dtHours <= g.maxDtHours &&
      !f.numConf;
    if (!ok) return hard("development-gate");
  }
  // the judge reads leads too; the headlines announcing different kinds of event overrule a lead mix-up
  if (llm === "same" && f.tClassConf && f.langSame) return hard("headline-event");
  if (llm === "same") {
    if (f.numConf && !f.numNear) return hard("number");
    if (f.unitConf) return hard("count-unit");
    if (f.objConf) return hard("count-object");
  }
  return { final: llm, vetoed: null };
}

// ---------------------------------------------------------------------------------------------------------------
// Audit table + cache

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface Judgment {
  a: string;
  b: string;
  model: string;
  prompt: string;
  pModel: number;
  llm: LlmVerdict | null;
  reason: string;
  raw: string;
  vetoed: string | null;
  final: FinalVerdict;
  ms: number;
}

export function saveJudgment(sqlite: Database.Database, j: Judgment, now = new Date().toISOString()): void {
  ensureDedupeTables(sqlite);
  const [a, b] = j.a < j.b ? [j.a, j.b] : [j.b, j.a];
  sqlite
    .prepare(
      `INSERT INTO dedupe_judgments (a_id, b_id, model, prompt, p_model, llm_verdict, reason, raw, vetoed, final, ms, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(a_id, b_id, model, prompt) DO UPDATE SET p_model = excluded.p_model, llm_verdict = excluded.llm_verdict,
         reason = excluded.reason, raw = excluded.raw, vetoed = excluded.vetoed, final = excluded.final, ms = excluded.ms,
         created_at = excluded.created_at`,
    )
    .run(
      a,
      b,
      j.model,
      j.prompt,
      j.pModel,
      j.llm,
      j.reason,
      j.raw.slice(0, 600),
      j.vetoed,
      j.final,
      j.ms,
      now,
    );
}

/** Final verdict per pair for the articles of a window (latest judgment of the current prompt version wins). */
export function loadJudgments(
  sqlite: Database.Database,
  sinceIso: string,
  prompt = JUDGE_PROMPT_VERSION,
): Map<string, FinalVerdict> {
  ensureDedupeTables(sqlite);
  const rows = sqlite
    .prepare(
      `SELECT a_id, b_id, final FROM dedupe_judgments WHERE prompt = ? AND created_at >= ? ORDER BY created_at ASC`,
    )
    .all(prompt, sinceIso) as { a_id: string; b_id: string; final: FinalVerdict }[];
  const out = new Map<string, FinalVerdict>();
  for (const r of rows) out.set(`${r.a_id}|${r.b_id}`, r.final);
  return out;
}

export function hasJudgment(
  sqlite: Database.Database,
  a: string,
  b: string,
  model: string,
  prompt = JUDGE_PROMPT_VERSION,
): boolean {
  ensureDedupeTables(sqlite);
  const [x, y] = a < b ? [a, b] : [b, a];
  return !!sqlite
    .prepare("SELECT 1 FROM dedupe_judgments WHERE a_id = ? AND b_id = ? AND model = ? AND prompt = ?")
    .get(x, y, model, prompt);
}

/** Is this pair a candidate for the judge (model not sure, hard rules did not decide, embeddings say plausible)? */
export function isBorderline(d: PairDecision): boolean {
  if (d.rule !== null && d.rule !== "cross-region-weak" && d.rule !== "cross-language-weak") return false;
  if (d.p < JUDGE_BAND.lo || d.p >= JUDGE_BAND.hi) return false;
  const e = d.f.embCos;
  return e === null || e >= JUDGE_MIN_EMB;
}

/** Run the judge on one pair: ask, parse, apply vetoes. Never throws (a failure is a null verdict = "different"). */
export async function judgePair(
  client: JudgeClient,
  a: JudgeSide,
  b: JudgeSide,
  d: Pick<PairDecision, "f" | "rule" | "p">,
): Promise<Judgment> {
  const t0 = performance.now();
  const { system, user } = judgePrompt(a, b);
  let ans: JudgeAnswer = { verdict: null, reason: "", raw: "" };
  try {
    ans = parseJudge(await client.complete(system, user));
  } catch (e) {
    ans = { verdict: null, reason: `error: ${(e as Error).message.slice(0, 120)}`, raw: "" };
  }
  const v = ans.verdict ? applyVetoes(ans.verdict, d) : { final: "different" as const, vetoed: "no-answer" };
  return {
    a: a.id,
    b: b.id,
    model: client.model,
    prompt: JUDGE_PROMPT_VERSION,
    pModel: d.p,
    llm: ans.verdict,
    reason: ans.reason,
    raw: ans.raw,
    vetoed: v.vetoed,
    final: v.final,
    ms: Math.round(performance.now() - t0),
  };
}

/** Newest judge decisions for the admin audit view. */
export function listJudgments(sqlite: Database.Database, limit = 100) {
  ensureDedupeTables(sqlite);
  return sqlite
    .prepare(
      `SELECT j.id, j.a_id AS aId, j.b_id AS bId, j.model, j.prompt, j.p_model AS pModel, j.llm_verdict AS llm, j.reason,
              j.vetoed, j.final, j.ms, j.created_at AS at, ta.title AS aTitle, tb.title AS bTitle
       FROM dedupe_judgments j
       LEFT JOIN articles ta ON ta.id = j.a_id LEFT JOIN articles tb ON tb.id = j.b_id
       ORDER BY j.id DESC LIMIT ?`,
    )
    .all(limit);
}
