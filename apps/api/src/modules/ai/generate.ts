import { LIMITS } from "@ada/shared";
import { ProviderError } from "./anthropic";
import { claimDetails, claimPass } from "./claimpass";
import { COHERENCE_SUMMARY_MIN, COHERENCE_WHY_MIN } from "./coherence";
import {
  buildCorpus,
  copiedRun,
  type GateItem,
  type GenOutput,
  neutralityViolations,
  type OutputGateReport,
  quoteProblems,
  runOutputGates,
  sanitizeTags,
  synthesisParagraphs,
} from "./gates";
import { pickPromptItems } from "./prompts-local";
import { cleanItem } from "./sanitize";
import { foldedTokens, hasAttribution } from "./text";
import { dative } from "./turkish";
import type { AiInputItem, GateId, LlmPriority, LlmRequest, LlmResult, StoryGen } from "./types";

/** Words of distinct-source titles + excerpts: synthesis needs enough material (BRIEF section 5), never padding. */
export function materialWords(items: { sourceId: string; title: string; excerpt: string }[]): number {
  const seen = new Set<string>();
  let n = 0;
  for (const i of items) {
    if (seen.has(i.sourceId)) continue;
    seen.add(i.sourceId);
    n += `${i.title} ${i.excerpt}`.split(/\s+/u).filter(Boolean).length;
  }
  return n;
}
export const SYNTHESIS_MIN_MATERIAL_WORDS = 150;
/** A single-source story gets a "why it matters" only when the source holds enough material to ground it. */
export const WHY_MIN_MATERIAL_SINGLE = 40;
/**
 * Local 8B-class models turn N words of title + excerpt material into about 0.45 N words of synthesis without padding
 * (measured: 281 -> 128, 154 -> 99, 138 -> 121 words), so a 150-word synthesis needs about 330 words of material.
 * Below that the call only produces a padded text that the size gate drops, 20-40 s wasted per story.
 */
export const SYNTHESIS_MIN_MATERIAL_WORDS_LOCAL = 320;

/** Attempt log: how many model calls were needed and what the first attempt failed on (bench / admin). */
export interface AttemptInfo {
  attempts: number;
  firstFailed: GateId[];
  firstDetails: string[];
  /** every model result of the run (sum latency / tokens over these) */
  results: LlmResult[];
  /** optional parts dropped because they failed a gate while the core (headline, summary) passed */
  salvaged: string[];
  /** texts rewritten by the targeted repair pass */
  repairs: number;
  /** items left out of the prompt because they belong to another event (topic focus) */
  focusDropped?: number;
  /** claims removed by the claim pass (`claim:<field>:<rule>:<detail>`), see claimpass.ts */
  claimsDropped: string[];
}
export type Generated = (
  | { kind: "ok"; out: GenOutput; res: LlmResult; report: OutputGateReport }
  | { kind: "gate"; failed: GateId[]; details: string[]; res?: LlmResult }
  | { kind: "provider"; errKind: "refusal" | "invalid" | "truncated" }
  | { kind: "error"; err: Error }
) & { info: AttemptInfo };

export interface GenerateArgs {
  call: (req: LlmRequest) => Promise<LlmResult>;
  kind: "story" | "article";
  items: (GateItem & { privateText?: string })[];
  originalTitle: string;
  leadShortId: string;
  /** story has a sensitive class: no "why it matters" */
  sensitive: boolean;
  terms: string[];
  priority: LlmPriority;
  /** accept the core when only optional parts fail (local models); default false = all-or-nothing as for Claude */
  salvage?: boolean;
  /** request the "why it matters" line (default true); local models can switch it off */
  why?: boolean;
  /** output coherence (coherence.ts): similarity of texts to the original title; summary far from the headline fails */
  similarity?: import("./coherence").SimilarityFn;
  /** topic focus (coherence.ts): indices of the items to keep when the cluster mixes unrelated events */
  focus?: import("./coherence").FocusFn;
  /** entailment call of the claim pass: off = lexical checks only (default for local: "why") */
  verify?: "off" | "why" | "all";
  /** stop starting new model calls (repair rounds, retries) once the story used this many ms; default 240 000 */
  maxMs?: number;
}

const toGen = (g: StoryGen): GenOutput => ({
  headline: g.headline,
  summary: g.summary,
  why: g.why,
  keyPoints: g.keyPoints,
  synthesis: g.synthesis,
  tags: g.tags ?? null,
});

/**
 * Model call + gates G5-G9 (+ language, repetition, checker pass), one regeneration with the failure named, then
 * give up (callers serve extractive text). Pure with respect to storage: the pipeline, the worker CLI and the
 * benchmark all use this same function, so what the bench measures is what production does.
 */
export async function generateWithGates(a: GenerateArgs): Promise<Generated> {
  let pool = a.items.map(cleanItem);
  let focusDropped = 0;
  if (a.focus && a.kind === "story" && a.items.length >= 2) {
    const keep = await a.focus(pool, a.leadShortId);
    if (keep && keep.length > 0 && keep.length < pool.length) {
      pool = keep.map((i) => pool[i] as (typeof pool)[number]);
      focusDropped = a.items.length - keep.length;
    }
  }
  const shown = pickPromptItems(pool);
  const distinct = new Set(shown.map((i) => i.sourceId)).size;
  const wantSynthesis =
    a.kind === "story" &&
    distinct >= 2 &&
    materialWords(shown) >= (a.salvage ? SYNTHESIS_MIN_MATERIAL_WORDS_LOCAL : SYNTHESIS_MIN_MATERIAL_WORDS);
  const wantWhy =
    a.kind === "story" &&
    !a.sensitive &&
    (a.why ?? true) &&
    (distinct >= 2 || (!!a.salvage && materialWords(shown) >= WHY_MIN_MATERIAL_SINGLE));
  let note: string | undefined;
  let last: { failed: GateId[]; details: string[]; res?: LlmResult } | null = null;
  const info: AttemptInfo = {
    attempts: 0,
    firstFailed: [],
    firstDetails: [],
    results: [],
    salvaged: [],
    repairs: 0,
    focusDropped,
    claimsDropped: [],
  };
  const tries: { out: GenOutput; res: LlmResult; unsupported: { field: string; text: string }[] }[] = [];
  const budget = a.maxMs ?? 240_000;
  const spent = (): number => info.results.reduce((n, r) => n + r.latencyMs, 0);
  const gateCtx = {
    items: shown,
    originalTitle: a.originalTitle,
    contestedTerms: a.terms,
  };
  const finalOk = (
    out: GenOutput,
    res: LlmResult,
    report: OutputGateReport,
    _info: AttemptInfo,
  ): { ok: true; gen: Generated } => ({
    ok: true,
    gen: {
      kind: "ok",
      out: { ...out, tags: sanitizeTags(out.tags, buildCorpus(shown)).tags },
      res,
      report,
      info,
    },
  });
  // Claim pass (local models, stories): see claimpass.ts. Returns the accepted generation or the reasons it failed.
  const claimCheck = !!a.salvage && a.kind === "story";
  const finish = async (
    out: GenOutput,
    res: LlmResult,
    report: OutputGateReport,
    salvaged: string[] = [],
  ): Promise<
    | { ok: true; gen: Generated }
    | { ok: false; details: string[]; unsupported: { field: string; text: string }[] }
  > => {
    let fin = { out, report };
    if (a.similarity && a.kind === "story" && shown.length >= 2) {
      const sims = await a.similarity(a.originalTitle, [
        fin.out.summary,
        ...(fin.out.why ? [fin.out.why] : []),
      ]);
      if (sims) {
        const [sSum, sWhy] = sims;
        if ((sSum ?? 1) < COHERENCE_SUMMARY_MIN)
          return {
            ok: false,
            details: [
              `coherence:summary:${(sSum ?? 0).toFixed(2)}: özet başlıktaki olaydan uzaklaştı, yalnızca "${a.originalTitle.slice(0, 80)}" olayını anlat`,
            ],
            unsupported: [{ field: "summary", text: "off-topic" }],
          };
        if (fin.out.why && sWhy !== undefined && sWhy < COHERENCE_WHY_MIN) {
          info.claimsDropped.push(`claim:why:coherence:${sWhy.toFixed(2)}`);
          const o2 = { ...fin.out, why: null };
          fin = { out: o2, report: runOutputGates(o2, { ...gateCtx, mode: "llm", wantSynthesis }) };
        }
      }
    }
    if (claimCheck) {
      const cp = await claimPass(fin.out, {
        items: shown,
        payloadItems: shown,
        call: a.call,
        priority: a.priority,
        leadShortId: a.leadShortId,
        // one-source stories of the backlog (low priority) get the cheap lexical checks only: no extra model call
        entail: (a.verify ?? "why") !== "off" && !(distinct < 2 && a.priority === "low"),
      });
      info.results.push(...cp.results);
      if (cp.dropped.length > 0) {
        const rep2 = runOutputGates(cp.out, { ...gateCtx, mode: "llm", wantSynthesis });
        const coreDropped = cp.dropped.some((d) => d.field === "summary");
        if (cp.failedCore || !rep2.ok) {
          const unsupported = cp.dropped.map((d) => ({
            field:
              d.field === "keyPoint" ? `keyPoint${d.index}` : d.field === "synthesis" ? "synthesis" : d.field,
            text: d.detail || d.text,
          }));
          // a synthesis that failed the size gate after trimming is simply dropped (optional part)
          if (!cp.failedCore && rep2.failed.every((f) => f === "size") && cp.out.synthesis) {
            const noSyn = { ...cp.out, synthesis: null };
            const rep3 = runOutputGates(noSyn, { ...gateCtx, mode: "llm", wantSynthesis: false });
            if (rep3.ok) {
              info.claimsDropped.push(...claimDetails(cp.dropped), "synthesis:size");
              info.salvaged = [...salvaged, "synthesis"];
              return finalOk(noSyn, res, rep3, info);
            }
          }
          return {
            ok: false,
            details: [...claimDetails(cp.dropped), ...(rep2.ok ? [] : rep2.details)],
            unsupported: coreDropped ? unsupported : unsupported.filter((u) => u.field !== "summary"),
          };
        }
        info.claimsDropped.push(...claimDetails(cp.dropped));
        fin = { out: cp.out, report: rep2 };
      }
    }
    if (salvaged.length) info.salvaged = salvaged;
    return finalOk(fin.out, res, fin.report, info);
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0 && spent() > budget) break;
    info.attempts++;
    const payload =
      a.kind === "story"
        ? {
            task: "story" as const,
            items: shown,
            leadShortId: a.leadShortId,
            wantSynthesis,
            wantWhy,
            retryNote: note,
          }
        : { task: "article" as const, items: [shown[0] as AiInputItem] as [AiInputItem], retryNote: note };
    let res: LlmResult;
    try {
      res = await a.call({ payload, tier: "fast", priority: a.priority });
    } catch (err) {
      if (
        err instanceof ProviderError &&
        (err.kind === "refusal" || err.kind === "invalid" || err.kind === "truncated")
      )
        return { kind: "provider", errKind: err.kind, info };
      return { kind: "error", err: err instanceof Error ? err : new Error(String(err)), info };
    }
    info.results.push(res);
    const out = toGen(res.data as StoryGen);
    const report = runOutputGates(out, { ...gateCtx, mode: "llm", wantSynthesis });
    // second-pass checker (local models, legacy provider-side verify): an unsupported summary/synthesis fails like a gate
    const bad = (res.meta?.verify?.unsupported ?? []).filter((u) => u.field !== "why");
    let claimBad: { field: string; text: string }[] = [];
    let claimDetail: string[] = [];
    if (report.ok && bad.length === 0) {
      const fin = await finish(out, res, report);
      if (fin.ok) return fin.gen;
      claimBad = fin.unsupported;
      claimDetail = fin.details;
    }
    const allBad = [...bad, ...claimBad];
    const detailsAll = [...report.details, ...claimDetail];
    if (attempt === 0 && !report.ok) {
      info.firstFailed = [...report.failed];
      info.firstDetails = [...report.details];
    }
    let cand = out;
    if (a.salvage && !report.ok && allBad.length === 0 && spent() < budget) {
      const rep = await repairTexts(a, shown, out, () => spent() < budget);
      if (rep) {
        info.results.push(...rep.results);
        info.repairs += rep.count;
        cand = rep.out;
        if (rep.report.ok) {
          const fin = await finish(cand, res, rep.report);
          if (fin.ok) return fin.gen;
          claimBad = fin.unsupported;
          claimDetail = fin.details;
        }
      }
    }
    const unsupportedAll = [...(res.meta?.verify?.unsupported ?? []), ...claimBad];
    tries.push({
      out: cand,
      res,
      unsupported: allBad.length > 0 || claimBad.length > 0 ? unsupportedAll : [],
    });
    if (a.salvage && a.kind === "story") {
      // The core (headline, summary) is fine and only optional parts fail: finish here instead of regenerating
      // everything (40-90 s on an 8B model). A synthesis that failed on size/overlap gets one synthesis-only retry.
      const early = salvage(cand, unsupportedAll, { ...gateCtx });
      if (early) {
        let fin = early;
        if (
          wantSynthesis &&
          early.dropped.includes("synthesis") &&
          cand.synthesis !== null &&
          spent() < budget
        ) {
          const again = await regenSynthesis(a, shown, early.out, synthNote(report.details));
          if (again) {
            info.results.push(again.res);
            info.attempts++;
            if (again.report.ok)
              fin = {
                out: again.out,
                report: again.report,
                dropped: early.dropped.filter((d) => d !== "synthesis"),
              };
          }
        }
        info.firstFailed = [...report.failed];
        info.firstDetails = [...report.details];
        const done = await finish(fin.out, res, fin.report, fin.dropped);
        if (done.ok) return done.gen;
        claimDetail = done.details;
      }
    }
    const failed = [...report.failed, ...(allBad.length ? (["verify"] as GateId[]) : [])];
    const details = [...detailsAll, ...bad.map((u) => `verify:${u.field}:${u.text}`)];
    last = { failed, details, res };
    if (attempt === 0) {
      info.firstFailed = failed;
      info.firstDetails = details;
    }
    // local models get a second try on every gate (the note names the failure); Claude keeps the strict contract
    if (!(report.retryable || (report.ok && allBad.length > 0) || (a.salvage && !report.ok))) break;
    note = retryNote(details);
  }
  // Partial acceptance: a good headline + summary is worth publishing even when an optional part (synthesis, "why",
  // one key point) failed a gate. Dropped parts are logged in info.salvaged; the gates re-run on what remains.
  let best: { out: GenOutput; res: LlmResult; report: OutputGateReport; dropped: string[] } | null = null;
  for (const t of a.salvage ? tries : []) {
    const sv = salvage(t.out, t.unsupported, { ...gateCtx });
    if (sv && (!best || sv.dropped.length < best.dropped.length))
      best = { out: sv.out, res: t.res, report: sv.report, dropped: sv.dropped };
  }
  // Last rescue before the verbatim extractive fallback: the summary kept copying the source, but the key points (short
  // fact statements) are fine. Compose the summary from them with the source named: abstractive, never copied.
  if (a.salvage && a.kind === "story" && !best) {
    for (const t of tries) {
      const rb = rebuildFromKeyPoints(t.out, t.unsupported, { ...gateCtx });
      if (rb && (!best || rb.out.keyPoints.length > best.out.keyPoints.length))
        best = { out: rb.out, res: t.res, report: rb.report, dropped: rb.dropped };
    }
  }
  if (best) {
    const done = await finish(best.out, best.res, best.report, best.dropped);
    if (done.ok) return done.gen;
    last = {
      failed: [...(last?.failed ?? []), "verify"],
      details: [...(last?.details ?? []), ...done.details],
      res: best.res,
    };
  }
  return { kind: "gate", failed: last?.failed ?? [], details: last?.details ?? [], res: last?.res, info };
}

/** Regenerate only the synthesis (the core stays), with the failure named; null when the call fails or yields nothing. */
async function regenSynthesis(
  a: GenerateArgs,
  shown: GenerateArgs["items"],
  base: GenOutput,
  note: string,
): Promise<{ out: GenOutput; res: LlmResult; report: OutputGateReport } | null> {
  let res: LlmResult;
  try {
    res = await a.call({
      payload: {
        task: "story",
        items: shown,
        leadShortId: a.leadShortId,
        wantSynthesis: true,
        wantWhy: false,
        only: "synthesis",
        retryNote: note,
      },
      tier: "fast",
      priority: a.priority,
    });
  } catch {
    return null;
  }
  const syn = (res.data as { synthesis?: string | null }).synthesis;
  if (typeof syn !== "string" || !syn.trim()) return null;
  const out: GenOutput = { ...base, synthesis: syn.trim() };
  const report = runOutputGates(out, {
    items: shown,
    originalTitle: a.originalTitle,
    contestedTerms: a.terms,
    mode: "llm",
    wantSynthesis: true,
  });
  return { out, res, report };
}

/** Up to two repair rounds: the second sees the rewrite that still failed (and the phrase it still copies). */
async function repairTexts(
  a: GenerateArgs,
  shown: GenerateArgs["items"],
  o: GenOutput,
  more: () => boolean = () => true,
): Promise<{ out: GenOutput; results: LlmResult[]; report: OutputGateReport; count: number } | null> {
  const results: LlmResult[] = [];
  let cur = o;
  let count = 0;
  let report: OutputGateReport | null = null;
  for (let round = 0; round < 2; round++) {
    if (round > 0 && !more()) break;
    const r = await repairRound(a, shown, cur);
    if (!r) break;
    results.push(r.res);
    count += r.count;
    cur = r.out;
    report = r.report;
    if (r.report.ok) break;
  }
  return report ? { out: cur, results, report, count } : null;
}

const MAX_REPAIR_TEXTS = 6;
/** Neutral wording for the most frequent contested terms (folded) in Turkish Cypriot and Turkish news. */
const NEUTRAL_SWAPS: Record<string, string> = {
  "guney kibris": 'yerine "Kıbrıs\'ın güneyi" yaz',
  "rum yonetimi": 'yerine "Kıbrıs\'ın güneyindeki yönetim" yaz (kaynakta geçiyorsa "GKRY")',
  kesinlikle: 'sözcüğünü at; kaynağın iddiasını "... dedi" diye aktar',
};

/** Per-text gate problems that a rewrite of that text can fix, phrased as instructions for the model. */
function textProblems(
  text: string,
  field: string,
  ctx: { inputTexts: string[]; corpusText: string; terms: string[]; names: string[] },
): string[] {
  const p: string[] = [];
  const c = copiedRun(text, ctx.inputTexts);
  if (c.run >= LIMITS.aiCopiedRunWords)
    p.push(
      `kaynaktan ${c.run} ardışık kelime kopyalandı ("${c.text}"): bu bölümü baştan, farklı kelimelerle kur`,
    );
  for (const w of neutralityViolations([text], ctx.terms))
    p.push(`"${w}" ifadesi yasak: ${NEUTRAL_SWAPS[w] ?? "kullanma, yalın olguyu yaz"}`);
  for (const q of quoteProblems([text], ctx.corpusText))
    p.push(`tırnak içi alıntı sorunlu (${q.slice(0, 40)}): dolaylı anlat, tırnak kullanma`);
  const needsAttribution = field === "summary" || field === "why" || field.startsWith("synthesis");
  if (
    needsAttribution &&
    !hasAttribution(text) &&
    !ctx.names.some((n) => foldedTokens(text).join(" ").includes(foldedTokens(n).join(" ")))
  )
    p.push('kaynağa atıf yok: kaynak adıyla ekle ("X\'e göre" ya da "X bildirdi")');
  return p;
}

/**
 * Targeted repair: rewrite only the texts that failed a per-text gate (copied run, loaded word, bad quote, missing
 * attribution) in one short model call, then re-run all gates on the result. Much cheaper than a regeneration and
 * far more reliable for "do not copy the source sentence", which small models handle badly when generating from scratch.
 */
async function repairRound(
  a: GenerateArgs,
  shown: GenerateArgs["items"],
  o: GenOutput,
): Promise<{ out: GenOutput; res: LlmResult; report: OutputGateReport; count: number } | null> {
  const ctx = {
    inputTexts: shown.flatMap((i) => [i.title, i.excerpt, ...(i.privateText ? [i.privateText] : [])]),
    corpusText: shown
      .map((i) => `${i.title}. ${i.excerpt}. ${i.sourceName}. ${i.privateText ?? ""}`)
      .join("\n"),
    terms: a.terms,
    names: shown.map((i) => i.sourceName),
  };
  const fields: { field: string; text: string }[] = [
    { field: "summary", text: o.summary },
    ...(o.why ? [{ field: "why", text: o.why }] : []),
    ...o.keyPoints.map((k, i) => ({ field: `keyPoint${i}`, text: k.text })),
    ...synthesisParagraphs(o.synthesis).map((t, i) => ({ field: `synthesis${i}`, text: t })),
  ];
  const todo = fields
    .map((f) => ({ ...f, problems: textProblems(f.text, f.field, ctx) }))
    .filter((f) => f.problems.length > 0)
    .slice(0, MAX_REPAIR_TEXTS);
  if (todo.length === 0) return null;
  let res: LlmResult;
  try {
    res = await a.call({
      payload: {
        task: "story",
        items: shown,
        leadShortId: a.leadShortId,
        wantSynthesis: false,
        wantWhy: false,
        repair: { texts: todo },
      },
      tier: "fast",
      priority: a.priority,
    });
  } catch {
    return null; // repair is best-effort: the caller falls back to regeneration / salvage
  }
  const rewritten = new Map(
    ((res.data as { texts?: { field: string; text: string }[] }).texts ?? [])
      .filter((t) => typeof t.text === "string" && t.text.trim().length > 0)
      .map((t) => [t.field, t.text.trim()] as const),
  );
  if (rewritten.size === 0) return null;
  const synth = synthesisParagraphs(o.synthesis).map((t, i) => rewritten.get(`synthesis${i}`) ?? t);
  const out: GenOutput = {
    ...o,
    summary: rewritten.get("summary") ?? o.summary,
    why: o.why ? (rewritten.get("why") ?? o.why) : o.why,
    keyPoints: o.keyPoints.map((k, i) => ({ ...k, text: rewritten.get(`keyPoint${i}`) ?? k.text })),
    synthesis: o.synthesis ? synth.join("\n\n") : o.synthesis,
  };
  const report = runOutputGates(out, {
    items: shown,
    originalTitle: a.originalTitle,
    contestedTerms: a.terms,
    mode: "llm",
    wantSynthesis: false,
  });
  return { out, res, report, count: rewritten.size };
}

const HINTS: Record<string, string> = {
  overlap: "kaynaktan ardışık kelime kopyaladın: olguyu tamamen kendi cümlenle yeniden kur",
  neutrality: "yasak ya da yüklü ifadeyi çıkar, yalnızca olguyu yaz",
  size: "boyut ve biçim sınırlarına uy (sentez 150-230 kelime; yetmiyorsa synthesis'i boş bırak)",
  repetition: "tekrar eden cümle ya da ifadeleri kaldır",
  attribution: "özet ve her paragraf kaynağa atıf yapsın",
  grounding: "girdide olmayan sayı, ad ya da nedeni çıkar",
  language: "yalnızca Türkçe yaz",
  verify: "kaynaklarda dayanağı olmayan ifadeyi çıkar",
};
/** What the model is told on the regeneration: the failing gate details plus one plain instruction per gate. */
export function retryNote(details: string[]): string {
  const head = details.slice(0, 4).join("; ");
  const kinds = [...new Set(details.map((d) => d.split(":")[0] ?? ""))].filter((k) => HINTS[k]);
  return kinds.length ? `${head}. Yapılacak: ${kinds.map((k) => HINTS[k]).join("; ")}` : head;
}

/** Note for a synthesis-only regeneration: too-short texts are asked to grow from the sources, never to pad. */
export function synthNote(details: string[]): string {
  const short = details.find((d) => /^size:synthesis:\d+<\d+ words/u.test(d));
  const rest = details.filter((d) => !d.startsWith("size:") && !d.startsWith("headline:"));
  const parts: string[] = [];
  if (short)
    parts.push(
      `${short.replace("size:", "")}; kaynaklardaki tüm ayrıntıları (sayı, ad, atıflı iddia, kaynakların farkı) kullanarak 170-230 kelimeye tamamla, yorum ekleme`,
    );
  if (rest.length) parts.push(retryNote(rest));
  return parts.join(". ") || retryNote(details);
}

interface SalvageCtx {
  items: GateItem[];
  originalTitle: string;
  contestedTerms: string[];
}

const squash = (x: string): string => x.trim().replace(/\s+/gu, " ");

/** Lowercase the first letter after "X'e göre" unless the word is a name (it never appears in lowercase in the sources). */
function decap(text: string, lowerWords: Set<string>): string {
  const w = text.split(" ")[0] ?? "";
  const bare = w.replace(/[.,;:!?"'’”]+$/gu, "");
  if (!/^\p{Lu}\p{Ll}+$/u.test(bare)) return text; // acronym, number, already lower
  const lower = bare.toLocaleLowerCase("tr");
  return lowerWords.has(lower) || [...lowerWords].some((x) => x.replace(/[.,;:!?"'’”]+$/gu, "") === lower)
    ? lower + text.slice(bare.length)
    : text;
}

/**
 * Rescue for a summary that fails (copied source sentence, missing attribution, size): compose a new summary from the
 * short key points that pass the gates, prefixed with the source name ("Habertürk haberine göre: ... ..."). Needs at
 * least two usable key points; every gate runs again on the result. Optional parts that fail are dropped.
 */
export function rebuildFromKeyPoints(
  o: GenOutput,
  unsupported: { field: string; text: string }[],
  ctx: SalvageCtx,
): { out: GenOutput; report: OutputGateReport; dropped: string[] } | null {
  const gate = (x: GenOutput) =>
    runOutputGates(x, {
      items: ctx.items,
      originalTitle: ctx.originalTitle,
      contestedTerms: ctx.contestedTerms,
      mode: "llm",
      wantSynthesis: false,
    });
  const bad = new Set(unsupported.map((u) => u.field));
  const nameOf = (k: GenOutput["keyPoints"][number]): string =>
    ctx.items.find((i) => k.evidence.includes(i.shortId))?.sourceName ?? ctx.items[0]?.sourceName ?? "";
  const usable: { k: GenOutput["keyPoints"][number]; i: number }[] = [];
  o.keyPoints.forEach((k, i) => {
    if (bad.has(`keyPoint${i}`) || k.evidence.length === 0) return;
    const text = squash(k.text).replace(/[.!?]+$/u, "");
    if (text.split(" ").length < 3) return;
    // a key point must stand on its own: test it inside a one-sentence summary
    const probe: GenOutput = {
      ...o,
      summary: `${nameOf(k)} haberine göre: ${text}.`,
      why: null,
      keyPoints: [k],
      synthesis: null,
    };
    if (gate(probe).ok) usable.push({ k: { ...k, text }, i });
  });
  if (usable.length < 2) return null;
  const corpusLower = new Set(
    ctx.items.flatMap((i) => `${i.title} ${i.excerpt}`.split(/\s+/u)).filter((w) => /^\p{Ll}/u.test(w)),
  );
  for (const n of [3, 2]) {
    const chosen = usable.slice(0, n);
    if (chosen.length < 2) continue;
    const names = [...new Set(chosen.map((c) => nameOf(c.k)).filter(Boolean))];
    const one = names.length === 1 ? dative(names[0] as string) : null;
    const who =
      names.length === 1
        ? one
          ? `${one} göre`
          : `${names[0] ?? ""} haberine göre,`
        : `${names.slice(0, -1).join(", ")} ve ${names[names.length - 1]} haberlerine göre`;
    const [first, ...rest] = chosen.map((c) => c.k.text);
    const summary = `${who} ${decap(first ?? "", corpusLower)}${rest.length ? `. ${rest.join(". ")}` : ""}.`;
    const cur: GenOutput = { ...o, summary, why: null, keyPoints: usable.map((u) => u.k), synthesis: null };
    const report = gate(cur);
    if (report.ok) {
      const dropped = ["summary:rebuilt", ...(o.why ? ["why"] : []), ...(o.synthesis ? ["synthesis"] : [])];
      return { out: cur, report, dropped };
    }
  }
  return null;
}

/**
 * Rebuild an output from the parts that pass: the core (summary) must pass every gate on its own; then key points,
 * "why" and the synthesis are added back one at a time and kept only if the whole still passes. Returns null when
 * the core itself fails (the story then falls back to extractive text) or when nothing had to be dropped.
 */
export function salvage(
  o: GenOutput,
  unsupported: { field: string; text: string }[],
  ctx: SalvageCtx,
): { out: GenOutput; report: OutputGateReport; dropped: string[] } | null {
  const gate = (x: GenOutput) =>
    runOutputGates(x, {
      items: ctx.items,
      originalTitle: ctx.originalTitle,
      contestedTerms: ctx.contestedTerms,
      mode: "llm",
      wantSynthesis: false,
    });
  const badFields = new Set(unsupported.map((u) => u.field));
  if (badFields.has("summary")) return null;
  let cur: GenOutput = { ...o, why: null, keyPoints: [], synthesis: null };
  if (!gate(cur).ok) return null;
  const dropped: string[] = [];
  const keep: GenOutput["keyPoints"] = [];
  o.keyPoints.forEach((k, i) => {
    const tryOut = { ...cur, keyPoints: [...keep, k] };
    if (!badFields.has(`keyPoint${i}`) && gate(tryOut).ok) {
      keep.push(k);
      cur = tryOut;
    } else dropped.push(`keyPoint${i}`);
  });
  if (o.why) {
    const tryOut = { ...cur, why: o.why };
    if (!badFields.has("why") && gate(tryOut).ok) cur = tryOut;
    else dropped.push("why");
  }
  if (o.synthesis) {
    const tryOut = { ...cur, synthesis: o.synthesis };
    if (!badFields.has("synthesis") && gate(tryOut).ok) cur = tryOut;
    else dropped.push("synthesis");
  }
  if (dropped.length === 0) return null; // nothing to drop: the original failure was not an optional part
  // a story that lost every key point and its synthesis is still an honest, shorter card
  return { out: cur, report: gate(cur), dropped };
}
