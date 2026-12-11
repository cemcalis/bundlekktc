import { foldTr, LIMITS, type SensitiveClass, TOPIC_SEEDS } from "@ada/shared";
import { sensitiveAiVerdict } from "../content/policy";
import { CATEGORY_SLUGS, THEME_SLUGS } from "./prompts-local";
import {
  extractDateWords,
  extractNumbers,
  extractProperNouns,
  foldedTokens,
  hasAttribution,
  tokenInCorpus,
  wordCount,
} from "./text";
import type { AiInputItem, GateId, StoryTags } from "./types";

/**
 * Legal gates G1-G9 (ARCHITECTURE section 7, CONTENT-POLICY section 5). Every function is pure:
 * no clock, no database, no network. Callers pass what the gate needs.
 */

export interface GateItem extends AiInputItem {
  /** effectiveSourcePolicy(source).aiAllowed */
  aiAllowed: boolean;
  /** effectiveSourcePolicy(source).excerptAllowed */
  excerptAllowed: boolean;
  sensitiveClass: SensitiveClass | null;
  electionPolitical: boolean;
}

export interface GateVerdict {
  ok: boolean;
  gate: GateId;
  /** story-level refusal vocabulary: thin | conflict | sensitive | election | source_policy | gate */
  reason?: string;
  detail?: string;
}
const pass = (gate: GateId): GateVerdict => ({ ok: true, gate });

// ---------------------------------------------------------------- G1 source
export function gateSource<T extends GateItem>(
  items: T[],
): { kept: T[]; dropped: T[]; verdict: GateVerdict } {
  const kept = items.filter((i) => i.aiAllowed && i.excerptAllowed);
  const dropped = items.filter((i) => !(i.aiAllowed && i.excerptAllowed));
  if (kept.length === 0)
    return { kept, dropped, verdict: { ok: false, gate: "source", reason: "source_policy" } };
  return { kept, dropped, verdict: pass("source") };
}

// ---------------------------------------------------------------- G2 topic
export interface StoryFacts {
  sensitiveClass: SensitiveClass | null;
  electionPolitical: boolean;
  sourceCount: number;
  firstPublishedAt: string;
  now: number;
}
export function gateTopic(items: GateItem[], story: StoryFacts): GateVerdict {
  const ctx = { now: story.now, firstPublishedAt: story.firstPublishedAt, sourceCount: story.sourceCount };
  const classes = new Set<SensitiveClass | null>([
    story.sensitiveClass,
    ...items.map((i) => i.sensitiveClass),
  ]);
  for (const c of classes) {
    const v = sensitiveAiVerdict(c, ctx);
    if (!v.ok) return { ok: false, gate: "sensitive", reason: "sensitive", detail: v.reason ?? undefined };
  }
  return pass("sensitive");
}

// ---------------------------------------------------------------- G3 election
export function gateElection(items: GateItem[], story: StoryFacts, electionMode: boolean): GateVerdict {
  if (!electionMode) return pass("election");
  const political =
    story.electionPolitical ||
    story.sensitiveClass === "election" ||
    items.some((i) => i.electionPolitical || i.sensitiveClass === "election");
  return political ? { ok: false, gate: "election", reason: "election" } : pass("election");
}

// ---------------------------------------------------------------- G4 evidence
const keyOf = (text: string): Map<string, Set<string>> => {
  const m = new Map<string, Set<string>>();
  const re = /(\d+(?:[.,]\d+)*)\s+(\p{L}{3,})(?:\s+(\p{L}{3,}))?/gu;
  for (const mt of text.matchAll(re)) {
    const num = mt[1] ?? "";
    const n = Number(num.replace(/[.,]/g, ""));
    if (n >= 1900 && n <= 2100) continue;
    const key = `${foldTr(mt[2] ?? "").slice(0, 5)} ${foldTr(mt[3] ?? "").slice(0, 5)}`;
    const s = m.get(key) ?? new Set<string>();
    s.add(num);
    m.set(key, s);
  }
  return m;
};

/** Material conflict: two different sources give different numbers for the same "<n> <noun> <verb>" key. */
export function detectConflict(items: { sourceId: string; title: string; excerpt: string }[]): string | null {
  const perKey = new Map<string, Map<string, Set<string>>>();
  for (const it of items) {
    for (const [k, nums] of keyOf(`${it.title}. ${it.excerpt}`)) {
      const bySource = perKey.get(k) ?? new Map<string, Set<string>>();
      const set = bySource.get(it.sourceId) ?? new Set<string>();
      for (const n of nums) set.add(n);
      bySource.set(it.sourceId, set);
      perKey.set(k, bySource);
    }
  }
  for (const [k, bySource] of perKey) {
    const sets = [...bySource.values()];
    for (let i = 0; i < sets.length; i++)
      for (let j = i + 1; j < sets.length; j++) {
        const a = sets[i];
        const b = sets[j];
        if (a && b && ![...a].some((x) => b.has(x))) return k;
      }
  }
  return null;
}

export function gateEvidence(items: GateItem[]): GateVerdict {
  const sources = new Set(items.map((i) => i.sourceId));
  const longest = Math.max(0, ...items.map((i) => i.excerpt.length));
  if (sources.size <= 1 && longest < LIMITS.thinEvidenceExcerptChars)
    return { ok: false, gate: "evidence", reason: "thin" };
  const conflict = detectConflict(items);
  if (conflict) return { ok: false, gate: "evidence", reason: "conflict", detail: conflict };
  return pass("evidence");
}

// ---------------------------------------------------------------- output gates
export interface GenOutput {
  headline?: string | null;
  summary: string;
  why?: string | null;
  keyPoints: { text: string; evidence: string[] }[];
  synthesis?: string | null;
  tags?: StoryTags | null;
}

/** Every text field of an output except the headline (which has its own fidelity check). */
export function bodyTexts(o: GenOutput): string[] {
  return [
    o.summary,
    o.why ?? "",
    ...o.keyPoints.map((k) => k.text),
    ...synthesisParagraphs(o.synthesis),
  ].filter(Boolean);
}
export const synthesisParagraphs = (s: string | null | undefined): string[] =>
  (s ?? "")
    .split(/\n{2,}/u)
    .map((p) => p.trim())
    .filter(Boolean);

interface InputCorpus {
  tokens: Set<string>;
  list: string[];
  /** folded, space-joined text of each input item (title + excerpt) and of all titles: used for topic evidence */
  itemTexts: string[];
  titleText: string;
  sourceNames: string[];
  numbers: Set<string>;
  dateWords: Set<string>;
}
export function buildCorpus(
  items: Pick<AiInputItem, "title" | "excerpt" | "sourceName" | "privateText">[],
): InputCorpus {
  const text = items
    .map((i) => `${i.title}. ${i.excerpt}. ${i.sourceName}. ${i.privateText ?? ""}`)
    .join("\n");
  const list = foldedTokens(text);
  return {
    tokens: new Set(list),
    list,
    itemTexts: items.map(
      (i) => ` ${foldedTokens(`${i.title}. ${i.excerpt}. ${i.privateText ?? ""}`).join(" ")} `,
    ),
    titleText: ` ${items.flatMap((i) => foldedTokens(i.title)).join(" ")} `,
    sourceNames: items.map((i) => i.sourceName),
    numbers: new Set(extractNumbers(text)),
    dateWords: new Set(extractDateWords(text)),
  };
}

/** G5: share of numbers, dates and proper nouns of `texts` found in the inputs (folded). 1 = fully grounded. */
export function groundingReport(
  texts: string[],
  corpus: InputCorpus,
): { score: number; total: number; missing: string[] } {
  const missing: string[] = [];
  let total = 0;
  for (const t of texts) {
    for (const n of extractNumbers(t)) {
      total++;
      if (!corpus.numbers.has(n)) missing.push(`number:${n}`);
    }
    for (const d of extractDateWords(t)) {
      total++;
      if (!corpus.dateWords.has(d)) missing.push(`date:${d}`);
    }
    for (const p of extractProperNouns(t)) {
      total++;
      if (!tokenInCorpus(p, corpus.tokens, corpus.list)) missing.push(`name:${p}`);
    }
  }
  return { score: total === 0 ? 1 : (total - missing.length) / total, total, missing };
}

const MAX_NAME_PHRASE = 14;

/**
 * G6: longest run of consecutive words (folded) copied from any input text; `n` default 8. Runs that are mostly
 * names, titles and numbers (>= 60 % capitalized or numeric words in the output: "Cumhurbaşkanı Tufan Erhürman ile
 * Kıbrıslı Rum lider Nikos Hristodulidis") are not sentence copying and are ignored, up to 14 words (a whole copied
 * sentence is always flagged).
 */
export function copiedRun(
  output: string,
  inputTexts: string[],
  n: number = LIMITS.aiCopiedRunWords,
): { run: number; phrase: string; text: string } {
  // words, with Turkish case suffixes after an apostrophe ("Erhürman'ın", "ABD'nin") counted as part of their name
  const toks = [...output.matchAll(/([’']?)([\p{L}\p{N}]+)/gu)];
  const raw = toks.map((m) => m[2] as string);
  const out = raw.map((w) => foldTr(w));
  const proper: boolean[] = [];
  toks.forEach((m, i) => {
    const w = m[2] as string;
    proper.push(m[1] ? (proper[i - 1] ?? false) : /^(?:\p{Lu}\p{Ll}+|\p{N}+|\p{Lu}{2,5})$/u.test(w));
  });
  if (out.length < n) return { run: 0, phrase: "", text: "" };
  const grams = new Set<string>();
  for (const t of inputTexts) {
    const w = foldedTokens(t);
    for (let i = 0; i + n <= w.length; i++) grams.add(w.slice(i, i + n).join(" "));
  }
  let best = 0;
  let bestAt = -1;
  for (let i = 0; i + n <= out.length; i++) {
    if (!grams.has(out.slice(i, i + n).join(" "))) continue;
    let j = i + n;
    while (j < out.length && grams.has(out.slice(j - n + 1, j + 1).join(" "))) j++;
    const caps = proper.slice(i, j).filter(Boolean).length;
    if (j - i <= MAX_NAME_PHRASE && caps / (j - i) >= 0.6) {
      i = j - 1;
      continue;
    }
    if (j - i > best) {
      best = j - i;
      bestAt = i;
    }
  }
  return {
    run: best,
    phrase: bestAt >= 0 ? out.slice(bestAt, bestAt + best).join(" ") : "",
    text: bestAt >= 0 ? raw.slice(bestAt, bestAt + best).join(" ") : "",
  };
}

export interface SizeOptions {
  mode: "llm" | "extractive";
  validEvidence: Set<string>;
  /** require a synthesis (multi-source material) */
  wantSynthesis?: boolean;
}
/** G7: size and format limits. Returns the list of problems (empty = ok). */
export function sizeProblems(o: GenOutput, opts: SizeOptions): string[] {
  const p: string[] = [];
  const sw = wordCount(o.summary);
  if (sw === 0) p.push("summary:empty");
  if (sw > LIMITS.aiSummaryMaxWords) p.push(`summary:${sw}>${LIMITS.aiSummaryMaxWords} words`);
  if (o.keyPoints.length > LIMITS.aiKeyPointsMax)
    p.push(`keypoints:${o.keyPoints.length}>${LIMITS.aiKeyPointsMax}`);
  o.keyPoints.forEach((k, i) => {
    const w = wordCount(k.text);
    if (w === 0) p.push(`keypoint${i}:empty`);
    if (w > LIMITS.aiKeyPointWords) p.push(`keypoint${i}:${w}>${LIMITS.aiKeyPointWords} words`);
    if (k.evidence.length === 0) p.push(`keypoint${i}:no-evidence`);
    if (k.evidence.some((e) => !opts.validEvidence.has(e))) p.push(`keypoint${i}:unknown-evidence`);
  });
  if (o.why && wordCount(o.why) > 30) p.push("why:>30 words");
  if (o.synthesis) {
    const w = wordCount(o.synthesis);
    const min = opts.mode === "llm" ? LIMITS.synthesisMinWords : 40;
    if (w < min) p.push(`synthesis:${w}<${min} words`);
    if (w > LIMITS.synthesisMaxWords) p.push(`synthesis:${w}>${LIMITS.synthesisMaxWords} words`);
  }
  return p;
}

const OWN_VOICE_LEXICON = [
  // speculation
  " muhtemelen",
  " olasilikla",
  " galiba",
  " sanirim",
  " belki ",
  " sanki ",
  " buyuk ihtimalle",
  " tahmin ediliyor",
  " olabilecegi",
  " gorunuse gore",
  // certainty / opinion / loaded
  " kesinlikle",
  " suphesiz",
  " maalesef",
  " ne yazik ki",
  " skandal",
  " rezalet",
  " korkunc",
  " sok edici",
  " dehset",
  " harika",
  " muhtesem",
  " felaket",
  " yazik",
  " umarim",
  " bence",
  " talihsiz",
  " cesur karar",
  " basari hikayesi",
  // cause / prediction in own voice
  " yuzunden",
  " sebep oldu",
  " neden oldu",
  " yol acti",
  " olacaktir",
  " edecektir",
  " gelecekte",
  " ileride",
  // filler / unsupported colour in own voice
  " kamuoyunda",
  " ilgiyle",
  " merak ediliyor",
  " merakla",
  " gelismeler bekleniyor",
  " onemli bir adim",
  " buyuk onem",
  " dikkat cekiyor",
  " tartisma yaratti",
  " endise yaratti",
  " endise verici",
  " umut verici",
  " sevindirici",
  " uzucu",
  // english
  " probably",
  " perhaps",
  " shocking",
  " outrageous",
  " terrible",
  " amazing",
  " will likely",
];

/** G8: neutrality in the AI's own voice. Returns offending terms (folded). */
export function neutralityViolations(texts: string[], contestedTerms: string[]): string[] {
  const hits = new Set<string>();
  for (const t of texts) {
    const f = ` ${foldTr(t)} `;
    for (const w of OWN_VOICE_LEXICON) if (f.includes(w)) hits.add(w.trim());
    // certain future in the AI's own voice ("rahatlayacaktir", "artacaktir")
    for (const m of f.matchAll(/\b\w*(?:acaktir|ecektir)\b/gu)) hits.add(m[0]);
    for (const term of contestedTerms) if (f.includes(` ${term}`)) hits.add(term);
  }
  return [...hits];
}

/** G9 (body): summary and every synthesis paragraph must carry an attribution marker or source name. */
export function attributionProblems(o: GenOutput, sourceNames: string[]): string[] {
  const p: string[] = [];
  const named = (t: string) => hasAttribution(t) || sourceNames.some((s) => foldTr(t).includes(foldTr(s)));
  if (!named(o.summary)) p.push("summary:no-attribution");
  if (o.why && !named(o.why)) p.push("why:no-attribution");
  synthesisParagraphs(o.synthesis).forEach((para, i) => {
    if (!named(para)) p.push(`synthesis${i}:no-attribution`);
  });
  return p;
}

/** G9 (headline): neutral headline keeps subject, attribution and every fact of the original, adds none. */
export function headlineProblems(neutral: string, original: string, contestedTerms: string[]): string[] {
  const p: string[] = [];
  if (!neutral.trim()) return ["empty"];
  if (neutral.length > LIMITS.headlineMax) p.push("too-long");
  const nn = new Set(extractNumbers(neutral));
  const on = new Set(extractNumbers(original));
  if ([...nn].some((x) => !on.has(x)) || [...on].some((x) => !nn.has(x))) p.push("numbers-changed");
  const oc = buildCorpus([{ title: original, excerpt: "", sourceName: "" }]);
  const nc = buildCorpus([{ title: neutral, excerpt: "", sourceName: "" }]);
  if (extractProperNouns(neutral).some((x) => !tokenInCorpus(x, oc.tokens, oc.list))) p.push("name-added");
  if (extractProperNouns(original).some((x) => !tokenInCorpus(x, nc.tokens, nc.list))) p.push("name-dropped");
  if (hasAttribution(original) && !hasAttribution(neutral)) p.push("attribution-dropped");
  if (extractDateWords(neutral).some((d) => !oc.dateWords.has(d))) p.push("date-added");
  if (neutralityViolations([neutral], contestedTerms).length > 0) p.push("not-neutral");
  return p;
}

// ---------------------------------------------------------------- local-model hardening
const TURKISH_FUNCTION = new Set(
  "ve ile bir bu icin gore olarak daha de da ama ancak kadar sonra once tarafindan ise ki mi olan oldu etti edildi bildirdi aciklad duyurdu".split(
    " ",
  ),
);
const ENGLISH_FUNCTION = new Set(
  "the of and to in is was for with that this on at by from as are were has have had will said its their been".split(
    " ",
  ),
);

/** Language gate: Turkish text only. Rejects foreign scripts (CJK/Cyrillic/Arabic leaks of multilingual models) and English prose. */
export function languageProblems(texts: string[], inputText: string): string[] {
  const p: string[] = [];
  const joined = texts.join(" ");
  const foreign = joined.match(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Thai}]/gu,
  );
  if (foreign) {
    const inInput = new Set(inputText.match(/[\p{Script=Han}\p{Script=Cyrillic}\p{Script=Arabic}]/gu) ?? []);
    if (foreign.some((c) => !inInput.has(c))) p.push("foreign-script");
  }
  const toks = foldedTokens(joined);
  if (toks.length >= 8) {
    const en = toks.filter((t) => ENGLISH_FUNCTION.has(t)).length;
    const tr = toks.filter((t) => TURKISH_FUNCTION.has(t)).length;
    if (en / toks.length > 0.08 && en > tr) p.push("english-prose");
    // Turkish prose of this length essentially always carries at least one Turkish-specific letter or function word
    if (toks.length >= 25 && tr === 0 && !/[çğıöşüÇĞİÖŞÜ]/u.test(joined)) p.push("not-turkish");
  }
  if (/<\/?(?:think|veri)>|```|\bnull\b|\bundefined\b|\[object|\[(?:kaynak|source)s?\s*:/iu.test(joined))
    p.push("artifact");
  // a text that trails off ("Toplam işlem hacmi...") copied a truncated source teaser: never publish a cut sentence
  if (/…|\.{3}/u.test(joined)) p.push("truncated");
  return p;
}

/** Repetition / degeneration detector: repeated sentences, a 4-gram seen 3+ times, or a copied key point. */
export function repetitionProblems(o: GenOutput): string[] {
  const p: string[] = [];
  const sentences = [o.summary, o.why ?? "", ...synthesisParagraphs(o.synthesis)]
    .flatMap((t) => t.split(/(?<=[.!?…])\s+/u))
    .map((x) => foldedTokens(x).join(" "))
    .filter((x) => x.split(" ").length >= 4);
  if (new Set(sentences).size < sentences.length) p.push("duplicate-sentence");
  // degeneration loops repeat a phrase inside one text; facts legitimately recur across summary, key points and synthesis
  const count4 = (texts: string[]) => {
    const grams = new Map<string, number>();
    for (const t of texts) {
      const w = foldedTokens(t);
      for (let i = 0; i + 4 <= w.length; i++) {
        const g = w.slice(i, i + 4).join(" ");
        grams.set(g, (grams.get(g) ?? 0) + 1);
      }
    }
    return grams;
  };
  const seen = new Set<string>();
  for (const t of bodyTexts(o)) {
    for (const [g, n] of count4([t])) {
      if (n < 3 || seen.has(g)) continue;
      seen.add(g);
      p.push(`ngram-x${n}:${g}`);
    }
  }
  for (const [g, n] of count4(bodyTexts(o))) if (n >= 5 && !seen.has(g)) p.push(`ngram-x${n}:${g}`);
  const kp = o.keyPoints.map((k) => foldedTokens(k.text).join(" "));
  if (new Set(kp).size < kp.length) p.push("duplicate-keypoint");
  return p.slice(0, 4);
}

const CAUSE_WORDS = [
  "cunku",
  "yuzunden",
  "nedeniyle",
  "sebebiyle",
  "dolayi",
  "nedenle",
  "sayesinde",
  "sonucunda",
  "bu nedenle",
  "bu yuzden",
];
/** Cause words in the output must also occur in the sources ("claims about causes unless in source"). */
export function causeProblems(texts: string[], corpusText: string): string[] {
  const src = ` ${foldTr(corpusText)} `;
  const hits: string[] = [];
  for (const t of texts) {
    const f = ` ${foldTr(t)} `;
    for (const w of CAUSE_WORDS) if (f.includes(` ${w} `) && !src.includes(` ${w} `)) hits.push(w);
  }
  return [...new Set(hits)];
}

const NUM_WORDS: Record<string, number> = {
  iki: 2,
  uc: 3,
  dort: 4,
  bes: 5,
  alti: 6,
  yedi: 7,
  sekiz: 8,
  dokuz: 9,
  yirmi: 20,
  otuz: 30,
  kirk: 40,
  elli: 50,
  altmis: 60,
  yetmis: 70,
  seksen: 80,
  doksan: 90,
  milyon: 1e6,
  milyar: 1e9,
};
/** Written-out numbers ("üç", "elli") must correspond to a number or the same word in the sources. */
export function numberWordProblems(texts: string[], corpusText: string): string[] {
  const corpusTokens = new Set(foldedTokens(corpusText));
  const corpusNums = new Set(extractNumbers(corpusText).map(Number));
  const miss: string[] = [];
  for (const t of texts) {
    for (const tok of foldedTokens(t)) {
      const v = NUM_WORDS[tok];
      if (v === undefined) continue;
      if (corpusTokens.has(tok) || corpusNums.has(v) || (v >= 1e6 && [...corpusNums].some((n) => n >= v)))
        continue;
      // "20 bin" style: accept when any number with the same leading digits exists
      if ([...corpusNums].some((n) => String(n).startsWith(String(v)))) continue;
      miss.push(tok);
    }
  }
  return [...new Set(miss)];
}

/** Quoted spans: at most 7 words and every quote must occur in the sources (no invented quotations). */
export function quoteProblems(texts: string[], corpusText: string): string[] {
  const src = foldedTokens(corpusText).join(" ");
  const p: string[] = [];
  for (const t of texts) {
    for (const m of t.matchAll(/["“”„«]([^"“”„«»]{3,400})["“”«»]/gu)) {
      const q = m[1] ?? "";
      const words = foldedTokens(q);
      if (words.length > 7) p.push(`quote-too-long:${words.length}`);
      else if (words.length >= 2 && !src.includes(words.join(" ")))
        p.push(`quote-invented:${q.slice(0, 40)}`);
    }
  }
  return p;
}

/** Keep only taxonomy-valid category/topics and entities that appear in the sources. Never fails an output. */
export function sanitizeTags(
  tags: StoryTags | null | undefined,
  corpus: Pick<InputCorpus, "tokens" | "list"> &
    Partial<Pick<InputCorpus, "itemTexts" | "titleText" | "sourceNames">>,
): { tags: StoryTags | null; dropped: string[] } {
  if (!tags) return { tags: null, dropped: [] };
  const dropped: string[] = [];
  const category =
    tags.category && (CATEGORY_SLUGS as string[]).includes(tags.category) ? tags.category : null;
  if (tags.category && !category) dropped.push(`category:${tags.category}`);
  // a topic must be in the taxonomy AND one of its matching hints must occur in the sources: small models attach
  // "ulasim" to a golf tournament or "doviz" to a diplomatic meeting when the list is all they see
  const haystack = ` ${corpus.list.join(" ")} `;
  const occurs = (text: string, h: string): boolean => {
    const f = foldTr(h);
    return f.length <= 3 ? text.includes(` ${f} `) : text.includes(` ${f}`);
  };
  // evidence = a hint in a source TITLE, or in at least two different sources (one stray "dolar" in a net-worth
  // sentence must not make a story a "currency" story)
  const hinted = (slug: string): boolean => {
    const seed = TOPIC_SEEDS.find((x) => x.slug === slug);
    if (!seed) return false;
    const hints = [slug, foldTr(seed.tr), ...(seed.aliases ?? [])];
    if (!corpus.titleText || !corpus.itemTexts) return hints.some((h) => occurs(haystack, h));
    const titleText = corpus.titleText;
    const itemTexts = corpus.itemTexts;
    return hints.some(
      (h) =>
        occurs(titleText, h) || itemTexts.filter((t) => occurs(t, h)).length >= Math.min(2, itemTexts.length),
    );
  };
  const outletSet = new Set((corpus.sourceNames ?? []).map((n) => foldedTokens(n).join(" ")));
  const topics = [...new Set(tags.topics)]
    .filter((t) => {
      const ok = (THEME_SLUGS as string[]).includes(t) && hinted(t);
      if (!ok) dropped.push(`topic:${t}`);
      return ok;
    })
    .slice(0, 3);
  const entities = [...new Set(tags.entities.map((e) => e.trim()).filter((e) => e.length >= 2))]
    .filter((e) => {
      const parts = foldedTokens(e);
      if (outletSet.has(parts.join(" "))) {
        dropped.push(`entity:${e}`); // a news outlet is the publisher, not a subject of the story
        return false;
      }
      const ok = parts.length > 0 && parts.every((x) => tokenInCorpus(x, corpus.tokens, corpus.list));
      if (!ok) dropped.push(`entity:${e}`);
      return ok;
    })
    .slice(0, 5);
  return { tags: { category, topics, entities }, dropped };
}

// ---------------------------------------------------------------- orchestration
export interface OutputGateContext {
  items: Pick<AiInputItem, "title" | "excerpt" | "sourceName" | "shortId" | "privateText">[];
  originalTitle: string;
  contestedTerms: string[];
  mode: "llm" | "extractive";
  wantSynthesis?: boolean;
}
export interface OutputGateReport {
  ok: boolean;
  failed: GateId[];
  details: string[];
  groundingScore: number;
  /** false => keep the original headline (isAi=false); never fails the whole output */
  headlineOk: boolean;
  /** G6/G7 failures are retried once with a note */
  retryable: boolean;
}

/** G5-G9 over one generated story output. */
export function runOutputGates(o: GenOutput, ctx: OutputGateContext): OutputGateReport {
  const failed = new Set<GateId>();
  const details: string[] = [];
  const corpus = buildCorpus(ctx.items);
  const texts = bodyTexts(o);

  const sz = sizeProblems(o, {
    mode: ctx.mode,
    validEvidence: new Set(ctx.items.map((i) => i.shortId)),
    wantSynthesis: ctx.wantSynthesis,
  });
  if (sz.length) {
    failed.add("size");
    details.push(...sz.map((x) => `size:${x}`));
  }
  const g = groundingReport(texts, corpus);
  if (ctx.mode === "llm") {
    if (g.missing.length) {
      failed.add("grounding");
      details.push(...g.missing.map((x) => `grounding:${x}`));
    }
    const inputTexts = ctx.items.flatMap((i) => [
      i.title,
      i.excerpt,
      ...(i.privateText ? [i.privateText] : []),
    ]);
    for (const t of texts) {
      const c = copiedRun(t, inputTexts);
      if (c.run >= LIMITS.aiCopiedRunWords) {
        failed.add("overlap");
        details.push(`overlap:${c.run} words: ${c.phrase}`);
        break;
      }
    }
    const nv = neutralityViolations(texts, ctx.contestedTerms);
    if (nv.length) {
      failed.add("neutrality");
      details.push(...nv.map((x) => `neutrality:${x}`));
    }
    const corpusText = ctx.items
      .map((i) => `${i.title}. ${i.excerpt}. ${i.sourceName}. ${i.privateText ?? ""}`)
      .join("\n");
    const extraG = [
      ...causeProblems(texts, corpusText).map((x) => `cause:${x}`),
      ...numberWordProblems(texts, corpusText).map((x) => `numword:${x}`),
      ...quoteProblems([...texts, o.headline ?? ""], corpusText),
    ];
    if (extraG.length) {
      failed.add("grounding");
      details.push(...extraG.map((x) => `grounding:${x}`));
    }
    const lang = languageProblems([...texts, o.headline ?? ""], corpusText);
    if (lang.length) {
      failed.add("language");
      details.push(...lang.map((x) => `language:${x}`));
    }
    const rep = repetitionProblems(o);
    if (rep.length) {
      failed.add("repetition");
      details.push(...rep.map((x) => `repetition:${x}`));
    }
  }
  const ap = attributionProblems(
    o,
    ctx.items.map((i) => i.sourceName),
  );
  if (ap.length) {
    failed.add("attribution");
    details.push(...ap.map((x) => `attribution:${x}`));
  }
  let headlineOk = true;
  if (o.headline && foldTr(o.headline) !== foldTr(ctx.originalTitle)) {
    const hp =
      ctx.mode === "llm"
        ? headlineProblems(o.headline, ctx.originalTitle, ctx.contestedTerms)
        : ["extractive"];
    if (hp.length) {
      headlineOk = false;
      details.push(...hp.map((x) => `headline:${x}`));
    }
  } else headlineOk = false; // identical to the original => not an AI headline
  const f = [...failed];
  return {
    ok: f.length === 0,
    failed: f,
    details,
    groundingScore: g.score,
    headlineOk,
    retryable:
      f.length > 0 &&
      f.every(
        (x) => x === "overlap" || x === "size" || x === "language" || x === "repetition" || x === "grounding",
      ),
  };
}
