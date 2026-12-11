import { SPECIFIC_CLASSES } from "./events";
import { type Doc, type Idf, type PairFeatures, pairFeatures } from "./features";

/**
 * Pair model: a logistic score over a handful of interpretable features, fitted on the labelled pairs in
 * test/fixtures/dedupe/pairs.jsonl (`pnpm --filter @ada/api dedupe:eval --fit`), wrapped by hard rules that no
 * score may override. Thresholds are chosen for >= 0.99 merge precision on that set (docs/DEDUPE.md).
 */
export const FEATURE_NAMES = [
  "bias",
  "cosT",
  "cosX",
  "contT",
  "contX",
  "shJ",
  "shC",
  "rare",
  "numShared",
  "numConf",
  "placeShared",
  "placeConf",
  "entSharedW",
  "entConf",
  "entConfW",
  "dt",
  "regionCross",
  "regionFar",
  "sameSource",
  "sameCredit",
  "sameImage",
  "simClose",
  "cngT",
  "cngX",
  "classShared",
  "classConf",
  "seriesConf",
  "dateConf",
  "embS",
  "embHi",
  "entJ",
  "entMix",
] as const;

export type Weights = Record<(typeof FEATURE_NAMES)[number], number>;

export const WEIGHTS: Weights = {
  bias: -1.84,
  cosT: 0.73,
  cosX: 1.51,
  contT: 0.29,
  contX: 1.26,
  shJ: 0.24,
  shC: 0.49,
  rare: 0.93,
  numShared: -0.15,
  numConf: -0.6,
  placeShared: 0.57,
  placeConf: -0.98,
  entSharedW: 0.54,
  entConf: -0.21,
  entConfW: -0.14,
  dt: -1.5,
  regionCross: 0.96,
  regionFar: 0.22,
  sameSource: -1.77,
  sameCredit: 0,
  sameImage: 0,
  simClose: 0.23,
  cngT: -0.06,
  cngX: 0.28,
  classShared: 0.4,
  classConf: 0.18,
  seriesConf: 0,
  dateConf: 0,
  embS: 0,
  embHi: 0,
  entJ: 0,
  entMix: 0,
};

/**
 * Weights when BOTH articles carry a bge-m3 embedding (refit with `dedupe:eval --fit --cv 5`, out-of-fold metrics in
 * docs/DEDUPE.md). Pairs without vectors use WEIGHTS, so the pure-algorithmic path is untouched.
 */
export const WEIGHTS_EMB: Weights = {
  bias: -2.19,
  cosT: 0.69,
  cosX: 1.03,
  contT: 0.41,
  contX: 0.95,
  shJ: 0.15,
  shC: 0.3,
  rare: 0.67,
  numShared: 0.47,
  numConf: -1.01,
  placeShared: 0.34,
  placeConf: -0.8,
  entSharedW: 0.32,
  entConf: -0.24,
  entConfW: -0.14,
  dt: -1.32,
  regionCross: 0.63,
  regionFar: 0.23,
  sameSource: -1.49,
  sameCredit: 0,
  sameImage: 0,
  simClose: 0.16,
  cngT: 0.07,
  cngX: 0.21,
  classShared: 0.38,
  classConf: 0.13,
  seriesConf: 0,
  dateConf: 0,
  embS: 1.43,
  embHi: 0.51,
  entJ: 0.47,
  entMix: -0.19,
};

export function vectorOf(f: PairFeatures): Record<(typeof FEATURE_NAMES)[number], number> {
  return {
    bias: 1,
    cosT: f.cosT,
    cosX: f.cosX,
    contT: f.contT,
    contX: f.contX,
    shJ: f.shJ,
    shC: f.shC,
    rare: Math.min(f.rare, 4) / 4,
    numShared: f.numShared > 0 ? 1 : 0,
    numConf: f.numConf ? 1 : 0,
    placeShared: f.placeShared > 0 ? 1 : 0,
    placeConf: f.placeConf ? 1 : 0,
    entSharedW: Math.min(f.entSharedW, 3) / 3,
    entConf: f.entConf ? 1 : 0,
    entConfW: Math.min(f.entConfW, 3) / 3,
    dt: Math.min(f.dtHours, 48) / 48,
    regionCross: f.regionRel === "cross" ? 1 : 0,
    regionFar: f.regionRel === "far" ? 1 : 0,
    sameSource: f.sameSource ? 1 : 0,
    sameCredit: f.sameCredit ? 1 : 0,
    sameImage: f.sameImage ? 1 : 0,
    simClose: f.simDist <= 6 ? 1 : 0,
    cngT: f.cngT,
    cngX: f.cngX,
    classShared: f.classShared.length > 0 ? 1 : 0,
    classConf: f.classConf ? 1 : 0,
    seriesConf: f.seriesConf ? 1 : 0,
    dateConf: f.dateConf ? 1 : 0,
    embS: f.embCos === null ? 0 : Math.max(0, Math.min(1, (f.embCos - 0.4) / 0.6)),
    embHi: f.embCos === null ? 0 : Math.max(0, f.embCos - 0.75) / 0.25,
    entJ: f.entJ,
    entMix: f.entMix ? 1 : 0,
  };
}

export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/** Weights for a pair: the embedding set when both sides have vectors, else the algorithmic set. */
export const weightsFor = (f: PairFeatures): Weights => (f.embCos === null ? WEIGHTS : WEIGHTS_EMB);

export function logit(f: PairFeatures, w: Weights = weightsFor(f)): number {
  const v = vectorOf(f);
  let z = 0;
  for (const k of FEATURE_NAMES) z += w[k] * v[k];
  return z;
}

export const DEDUPE_PARAMS = {
  /** Probability needed to call two articles "the same story". */
  same: 0.7,
  /** Probability at which two articles count as related developments. */
  related: 0.5,
  /** Window (ms) in which two articles may be the same story. */
  windowMs: 48 * 3_600_000,
  /** Summed idf of shared proper nouns needed for a cross-language twin. */
  xlEntW: 1.4,
  /** Identical headlines shorter than this many words are not trusted on their own. */
  titleMinWords: 4,
  /** A pair from different regions needs title cosine >= this or text cosine >= crossRegionCosX to merge. */
  selfRepostCosX: 0.75,
  selfRepostCosT: 0.5,
  crossRegionCosT: 0.45,
  crossRegionCosX: 0.5,
  /** MinHash Jaccard of the leads from which two articles count as one wire copy (one changed word keeps ~0.9). */
  wireMh: 0.72,
  /** Identical headline up to this gap when the text agrees (hours); within `titleDtHours` it is trusted on its own. */
  titleDtHours: 24,
  titleDtMaxHours: 48,
  /** Embedding cosine at which a cross-language pair with one shared anchor (entity / number / event class) is the same story. */
  xlEmb: 0.72,
  xlEmbWeak: 0.6,
} as const;

/**
 * Is the merge supported WITHOUT the embedding? A hard rule decided, or the algorithmic weights alone reach the merge
 * probability. Embedding-only links are the ones that can chain related-but-different stories, so the story engine
 * wants a second witness (or a very strong score, or the judge) for them.
 */
export function lexicalSame(d: PairDecision): boolean {
  if (d.f.embCos === null || d.rule !== null) return true;
  return sigmoid(logit(d.f, WEIGHTS)) >= DEDUPE_PARAMS.same;
}

export type Verdict = "same" | "related" | "different";

export interface PairDecision {
  p: number;
  verdict: Verdict;
  /** why a hard rule decided, if one did */
  rule: string | null;
  f: PairFeatures;
}

/** Score one pair. Hard rules first (exact URL, language, window), then the model. */
export function decidePair(a: Doc, b: Doc, idf: Idf, w?: Weights): PairDecision {
  const f = pairFeatures(a, b, idf);
  if (f.sameUrl) return { p: 1, verdict: "same", rule: "same-url", f };
  if (f.dtHours * 3_600_000 > DEDUPE_PARAMS.windowMs)
    return { p: 0, verdict: "different", rule: "window", f };
  if (!f.langSame) return crossLanguage(f);
  // different facts about one scene ("kaza: 2 ölü" vs "kaza: 3 yaralı") are two reports, never one
  if (f.unitConf) return { p: 0.55, verdict: "related", rule: "count-unit", f };
  // one tanker vs five tankers (number words normalised): the same noun with a different count is another report
  if (f.objConf) return { p: 0.55, verdict: "related", rule: "count-object", f };
  // explicit, different calendar dates in both headlines ("1 Aralık" vs "2 Aralık"): another day's item
  if (f.dateConf) return { p: 0.55, verdict: "related", rule: "date-conflict", f };
  // opposite moves in the two headlines ("yükselişle" vs "düşüşle"): day-end price items of different days
  if (f.dirConf) return { p: 0.55, verdict: "related", rule: "direction-conflict", f };
  // market-session reports: opening vs day-end items, or another session / day, are separate items (never one report)
  if (f.slotConf) return { p: 0.55, verdict: "related", rule: "session-slot", f };
  if (f.mktGap) return { p: 0.3, verdict: "different", rule: "market-session", f };
  // recurring formats: the same template on another day, or with another province/team/sign, is another item
  if (f.seriesConf) return { p: 0, verdict: "different", rule: "series-slot", f };
  if (f.seriesSame && f.dtHours > 10) return { p: 0, verdict: "different", rule: "series-day", f };
  // the very same headline (site suffixes aside) within a day: a republish, whoever published it
  if (a.tkey === b.tkey && a.tkeyWords >= DEDUPE_PARAMS.titleMinWords && !f.seriesSame) {
    if (f.dtHours <= DEDUPE_PARAMS.titleDtHours) return { p: 0.95, verdict: "same", rule: "same-title", f };
    // 24-48 h apart the identical headline may be a fresh edition of a recurring item: the text has to agree too
    if (
      f.dtHours <= DEDUPE_PARAMS.titleDtMaxHours &&
      !f.numConf &&
      !f.dateConf &&
      (f.cosX >= 0.6 || f.mhJ >= 0.5 || (f.embCos !== null && f.embCos >= 0.9))
    )
      return { p: 0.9, verdict: "same", rule: "same-title-late", f };
  }
  // reposted wire copy (agency text re-published by another outlet with a word or two changed, headline included):
  // the MinHash of the leads is near 1 and nothing contradicts it
  if (
    f.mhJ >= DEDUPE_PARAMS.wireMh &&
    f.cosT >= 0.3 &&
    // one outlet's own templated leads ("Son dakika ... deprem mi oldu?") are not wire copy: needs headline agreement
    (!f.sameSource || f.cosT >= 0.5) &&
    !f.numConf &&
    !f.placeConf &&
    !f.classConf &&
    !f.entConf &&
    !f.seriesSame
  )
    return { p: 0.93, verdict: "same", rule: "wire-copy", f };
  let p = sigmoid(logit(f, w ?? weightsFor(f)));
  // one outlet re-publishing its own item under a fresh URL / lightly edited headline: near-identical text, no conflict
  if (
    p < DEDUPE_PARAMS.same &&
    f.sameSource &&
    f.dtHours <= 36 &&
    f.cosX >= DEDUPE_PARAMS.selfRepostCosX &&
    f.cosT >= DEDUPE_PARAMS.selfRepostCosT &&
    !f.numConf &&
    !f.placeConf &&
    !f.classConf &&
    !f.entConf &&
    f.entConfW < 0.25 &&
    !f.seriesSame
  )
    return { p: DEDUPE_PARAMS.same + 0.02, verdict: "same", rule: "self-repost", f };
  // another outlet's region (KKTC vs Turkey vs world) is only the same story with strong textual agreement:
  // "Merkez Bankası faizi" (Ankara) and "KKTC Merkez Bankası mevduat faizi" share words, not news
  if (
    p >= DEDUPE_PARAMS.same &&
    f.regionRel !== "same" &&
    f.cosT < DEDUPE_PARAMS.crossRegionCosT &&
    f.cosX < DEDUPE_PARAMS.crossRegionCosX
  ) {
    p = DEDUPE_PARAMS.same - 0.01;
    const verdict: Verdict = "related";
    return { p, verdict, rule: "cross-region-weak", f };
  }
  const verdict: Verdict =
    p >= DEDUPE_PARAMS.same ? "same" : p >= DEDUPE_PARAMS.related ? "related" : "different";
  return { p, verdict, rule: null, f };
}

/**
 * Cross-language twins (TR report vs EN report of one event). Words never overlap, so the gate is deliberately
 * narrow: >= 2 strong shared proper nouns (or 1 + a shared number) AND the same specific kind of event
 * (death, arrest, court ruling, talks ...) within 24 h, with no number/place conflict. Anything weaker is at most
 * "related" and never merges.
 */
export function crossLanguage(f: PairFeatures): PairDecision {
  if (f.embCos !== null && f.dtHours <= 36 && !f.numConf && !f.placeConf && !f.classConf && !f.objConf) {
    // multilingual embeddings read the twin directly; one anchor (shared name / number / specific event) keeps it safe
    const anchor = f.entShared >= 1 || f.numShared >= 1 || f.classShared.some((c) => SPECIFIC_CLASSES.has(c));
    if (anchor && f.embCos >= DEDUPE_PARAMS.xlEmb)
      return { p: 0.78, verdict: "same", rule: "cross-language-emb", f };
    if (f.embCos >= DEDUPE_PARAMS.xlEmbWeak && anchor)
      return { p: 0.5, verdict: "related", rule: "cross-language-weak", f };
  }
  const specific = f.classShared.some((c) => SPECIFIC_CLASSES.has(c));
  const ents =
    f.entSharedW >= DEDUPE_PARAMS.xlEntW || (f.entShared >= 1 && f.numShared >= 1 && f.entSharedW >= 0.6);
  if (ents && specific && f.dtHours <= 24 && !f.numConf && !f.placeConf && !f.classConf)
    return { p: 0.75, verdict: "same", rule: "cross-language", f };
  if (ents && f.dtHours <= 24) return { p: 0.5, verdict: "related", rule: "cross-language-weak", f };
  return { p: 0, verdict: "different", rule: "language", f };
}
