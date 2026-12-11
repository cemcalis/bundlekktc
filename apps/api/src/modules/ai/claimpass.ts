import { type ClaimField, type ClaimInput, checkTexts, dropReasons, type FieldClaims } from "./claims";
import type { GenOutput } from "./gates";
import { foldedTokens, splitSentences } from "./text";
import type { AiInputItem, LlmPriority, LlmRequest, LlmResult } from "./types";

/**
 * Claim pass: the part of the faithfulness check that looks at what the text CLAIMS (see claims.ts). Runs on a
 * generated output that already passed G5-G9:
 *
 *  1. cheap lexical checks per claim (sentence of the summary, "why", every key point, every synthesis sentence);
 *     drop-level problems remove the claim without a model call;
 *  2. claims with check-level problems or risky verbs (intent, cause, decision, quantity) and the "why" go to one
 *     entailment call (a yes/no question per claim, qwen3:8b with thinking off);
 *  3. unsupported claims are DROPPED, not rewritten: a shorter true text beats a longer one with an invented word.
 *     When the summary loses every sentence the output fails (the caller regenerates once with the span named).
 */
export interface DroppedClaim {
  field: ClaimField;
  index: number;
  text: string;
  /** lexical rule or "entail" */
  by: string;
  detail: string;
}
export interface ClaimPassResult {
  out: GenOutput;
  dropped: DroppedClaim[];
  /** summary has no sentence left (or `why` support could not be judged and was dropped, which is not a failure) */
  failedCore: boolean;
  headlineDropped: boolean;
  results: LlmResult[];
  /** claims sent to the entailment pass / total claims checked */
  entailed: number;
  claims: number;
}

export interface ClaimPassArgs {
  items: (Pick<AiInputItem, "sourceName" | "title" | "excerpt" | "privateText"> & Partial<AiInputItem>)[];
  call: (req: LlmRequest) => Promise<LlmResult>;
  priority: LlmPriority;
  leadShortId: string;
  /** run the entailment call (verify != off) */
  entail: boolean;
  /** items as the model saw them (payload) */
  payloadItems: AiInputItem[];
  /** upper bound of claims per entailment call */
  maxEntail?: number;
}

const MAX_ENTAIL = 10;
/** Items shown to the checker: the ones that overlap with the claims most (shorter prompt, less to get confused by). */
const MAX_EVIDENCE_ITEMS = 4;

const stemsOf = (t: string): Set<string> =>
  new Set(
    foldedTokens(t)
      .filter((x) => x.length >= 4)
      .map((x) => (x.length > 5 ? x.slice(0, 5) : x)),
  );

export function selectEvidenceItems<T extends Pick<AiInputItem, "sourceName" | "title" | "excerpt">>(
  items: T[],
  claims: string[],
  n = MAX_EVIDENCE_ITEMS,
): T[] {
  if (items.length <= n) return items;
  const cs = stemsOf(claims.join(" "));
  const named = claims.map((c) => ` ${foldedTokens(c).join(" ")} `);
  const scored = items.map((it, i) => {
    const st = stemsOf(`${it.title} ${it.excerpt}`);
    let o = 0;
    for (const x of st) if (cs.has(x)) o++;
    const nm = foldedTokens(it.sourceName).join(" ");
    const mention = nm.length >= 3 && named.some((c) => c.includes(` ${nm} `)) ? 100 : 0;
    return { it, i, score: o + mention };
  });
  return scored
    .sort((x, y) => y.score - x.score || x.i - y.i)
    .slice(0, n)
    .sort((x, y) => x.i - y.i)
    .map((x) => x.it);
}

/** A quoted evidence span must really occur in the shown sources (>= 70 % of its stems), else the verdict is untrusted. */
export function evidenceFound(evidence: string, items: Pick<AiInputItem, "title" | "excerpt">[]): boolean {
  const ev = [...stemsOf(evidence)];
  if (ev.length === 0) return false;
  const have = stemsOf(items.map((i) => `${i.title} ${i.excerpt}`).join(" "));
  return ev.filter((x) => have.has(x)).length / ev.length >= 0.7;
}

const joinSentences = (s: string[]): string => s.join(" ").replace(/\s+/gu, " ").trim();

export async function claimPass(o: GenOutput, a: ClaimPassArgs): Promise<ClaimPassResult> {
  const inputs: ClaimInput[] = [
    { field: "summary", text: o.summary },
    ...(o.why ? [{ field: "why" as const, text: o.why }] : []),
    ...o.keyPoints.map((k, i) => ({ field: "keyPoint" as const, index: i, text: k.text })),
    ...(o.synthesis ?? "")
      .split(/\n{2,}/u)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t, i) => ({ field: "synthesis" as const, index: i, text: t })),
  ];
  const fields = checkTexts(inputs, a.items);
  const dropped: DroppedClaim[] = [];
  // an AI headline that adds words or flips a tense is replaced by the original title (never fails the story)
  let headline = o.headline ?? null;
  if (headline) {
    const hv = checkTexts([{ field: "headline", text: headline }], a.items)[0]?.verdicts[0];
    const hard = hv ? dropReasons(hv) : [];
    const novel = hv?.problems.filter((p) => p.kind === "novel" || p.kind === "substitution") ?? [];
    if (hv && (hard.length > 0 || novel.length > 0)) {
      dropped.push({
        field: "headline",
        index: 0,
        text: headline,
        by: (hard[0] ?? novel[0])?.kind ?? "headline",
        detail: (hard[0] ?? novel[0])?.detail ?? "",
      });
      headline = null;
    }
  }
  const gone = new Set<string>(); // `${field}:${index}:${claimIndex}`
  const key = (f: FieldClaims, i: number) => `${f.field}:${f.index}:${i}`;

  // 1. cheap drops
  for (const f of fields)
    f.verdicts.forEach((v, i) => {
      const dr = dropReasons(v);
      if (dr.length) {
        gone.add(key(f, i));
        dropped.push({
          field: f.field,
          index: f.index,
          text: v.text,
          by: dr[0]?.kind ?? "lexical",
          detail: dr[0]?.detail ?? "",
        });
      }
    });

  // 2. entailment candidates: check-level claims, risky claims, and always the "why"
  const cand: { f: FieldClaims; i: number; text: string; why: boolean }[] = [];
  for (const f of fields)
    f.verdicts.forEach((v, i) => {
      if (gone.has(key(f, i)) || f.field === "synthesis") return;
      const checkLevel = v.problems.some((p) => p.severity === "check");
      if (f.field === "why" || checkLevel || v.risky)
        cand.push({ f, i, text: v.text, why: f.field === "why" });
    });
  // why first, then claims with problems, then merely risky ones; cap the batch
  const rank = (c: (typeof cand)[number]) =>
    c.why ? 0 : c.f.verdicts[c.i]?.problems.some((p) => p.severity === "check") ? 1 : 2;
  cand.sort((x, y) => rank(x) - rank(y));
  const batch = cand.slice(0, a.maxEntail ?? MAX_ENTAIL);
  const results: LlmResult[] = [];
  let entailed = 0;
  if (batch.length > 0) {
    if (!a.entail) {
      // no checker: an unverified "why" is never published, and check-level claims with a concrete problem go too
      for (const c of batch) {
        const concrete = c.f.verdicts[c.i]?.problems.some(
          (p) => p.severity === "check" && p.kind !== "novel",
        );
        if (c.why || concrete) {
          gone.add(key(c.f, c.i));
          dropped.push({
            field: c.f.field,
            index: c.f.index,
            text: c.text,
            by: "unchecked",
            detail: "no checker",
          });
        }
      }
    } else {
      let verdicts: Map<number, { supported: boolean; span: string }> | null = null;
      const shownItems = selectEvidenceItems(
        a.payloadItems,
        batch.map((c) => c.text),
      );
      try {
        const res = await a.call({
          payload: {
            task: "story",
            items: shownItems,
            leadShortId: a.leadShortId,
            wantSynthesis: false,
            wantWhy: false,
            entail: { claims: batch.map((c, n) => ({ id: n, text: c.text })) },
          },
          tier: "fast",
          priority: a.priority,
        });
        results.push(res);
        entailed = batch.length;
        const rs = (
          res.data as {
            results?: {
              id: number;
              evidence?: string | null;
              supported: boolean;
              unsupported?: string | null;
            }[];
          }
        ).results;
        // quote-then-judge: "supported" needs a quote that really occurs in the sources
        verdicts = new Map(
          (rs ?? []).map((r) => [
            r.id,
            {
              supported: r.supported && !!r.evidence && evidenceFound(r.evidence, shownItems),
              span: r.unsupported ?? (r.supported ? "quote not found in the sources" : ""),
            },
          ]),
        );
      } catch {
        verdicts = null; // checker unavailable
      }
      batch.forEach((c, n) => {
        const v = verdicts?.get(n);
        if (v ? !v.supported : c.why) {
          gone.add(key(c.f, c.i));
          dropped.push({
            field: c.f.field,
            index: c.f.index,
            text: c.text,
            by: v ? "entail" : "unchecked",
            detail: v?.span ?? "no verdict",
          });
        }
      });
    }
  }

  // 3. rebuild the output without the dropped claims
  const keep = (f: FieldClaims): string[] =>
    f.verdicts.filter((_, i) => !gone.has(key(f, i))).map((v) => v.text);
  const find = (field: ClaimField, index = 0) => fields.find((f) => f.field === field && f.index === index);
  const sum = find("summary");
  const summarySentences = sum ? keep(sum) : [o.summary];
  const why = find("why");
  const whyKept = why ? keep(why) : null;
  const synth: string[] = [];
  for (const f of fields.filter((x) => x.field === "synthesis")) {
    const k = keep(f);
    if (k.length > 0) synth.push(joinSentences(k));
  }
  const keyPoints = o.keyPoints.filter((_, i) => {
    const f = find("keyPoint", i);
    return f ? keep(f).length > 0 : true;
  });
  const out: GenOutput = {
    ...o,
    headline,
    summary: joinSentences(summarySentences),
    why: o.why ? (whyKept && whyKept.length > 0 ? joinSentences(whyKept) : null) : (o.why ?? null),
    keyPoints,
    synthesis: o.synthesis ? (synth.length > 0 ? synth.join("\n\n") : null) : (o.synthesis ?? null),
  };
  return {
    out,
    dropped,
    failedCore: summarySentences.length === 0,
    headlineDropped: o.headline != null && headline === null,
    results,
    entailed,
    claims: fields.reduce((n, f) => n + f.verdicts.length, 0),
  };
}

/** Details in the format of the gate reports (retry notes, bench): `claim:<field>:<by>:<text>`. */
export const claimDetails = (d: DroppedClaim[]): string[] =>
  d.map(
    (x) =>
      `claim:${x.field}${x.field === "keyPoint" || x.field === "synthesis" ? x.index : ""}:${x.by}:${x.detail || x.text.slice(0, 60)}`,
  );

export { splitSentences };
