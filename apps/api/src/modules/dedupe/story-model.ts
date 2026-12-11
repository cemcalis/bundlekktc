import { foldTr } from "@ada/shared";
import { SPECIFIC_CLASSES } from "./events";
import { type Doc, type Idf, type PairFeatures, pairFeatures } from "./features";
import { decidePair, sigmoid } from "./model";
import type { StoryRep } from "./story-reps";
import { dot } from "./vec";

/**
 * Story-level model: do two STORIES (not two articles) report one event? The article-level pair model compares leads
 * and members one by one and merges on a single `same` link; what it misses are paraphrases whose headlines share
 * few rare words (TR headlines of one event, TR vs EN twins, agency rewrite vs outlet angle). This model reads the
 * story as a whole: centroid and lead embeddings, the best article pair, shared / conflicting entities, numbers and
 * places, event class, time gap, source overlap, size. A logistic score over those features is wrapped by strict vetoes
 * that no score can override (different counts, opposite direction, other day / slot of a recurring format, different
 * place or named people, window). Fitted with out-of-fold validation on `test/fixtures/dedupe/story-pairs.jsonl`
 * (`pnpm --filter @ada/api dedupe:eval --story-fit --cv 5`).
 */
export const STORY_FEATURES = [
  "bias",
  "cosC",
  "cosB",
  "cosL",
  "noEmb",
  "cosT",
  "cosX",
  "contT",
  "entJ",
  "entShared",
  "entConf",
  "numShared",
  "numConf",
  "placeShared",
  "placeConf",
  "classShared",
  "classConf",
  "dt",
  "srcOverlap",
  "size",
  "xlang",
  "regionCross",
  "bestP",
  "relatedAny",
  "rareTok",
  "noAnchor",
  "noAnchorCos",
] as const;
export type StoryFeatureName = (typeof STORY_FEATURES)[number];
export type StoryVec = Record<StoryFeatureName, number>;
export type StoryWeights = Record<StoryFeatureName, number>;

export const STORY_PARAMS = {
  /** Probability from which a story pair is merged without asking the judge. */
  merge: 0.95,
  /** Probability from which a pair goes to the (optional) LLM judge. */
  judgeLo: 0.6,
  /** Nearest article pairs of the two stories further apart than this (hours) never merge. */
  maxGapH: 30,
  /** Candidate floor for the centroid cosine. */
  minCos: 0.7,
  /** A merged story never grows beyond this many articles (no chaining). */
  maxArticles: 40,
  /** Stories examined: last article within this many hours. */
  windowH: 72,
  /** Cross-language twins need at least this embedding cosine on the centroid and on the best article pair. */
  xlCos: 0.8,
  /** best-article cosine below xlCos but from this value on: judge only, never an automatic merge */
  xlCosJudge: 0.7,
  /** centroid cosine floor for a TR/EN twin to reach the judge at all */
  xlCosC: 0.78,
  /** a token this distinctive (normalised idf) shared by two leads of one recurring format means the same slot */
  slotRareIdf: 0.5,
  /** summed idf of distinct named entities on each side, none shared, from which two stories are different (same language) */
  entConfW: 1.6,
} as const;

/** Fitted on the labelled story pairs (see docs/DEDUPE.md section 8). */
export const STORY_WEIGHTS: StoryWeights = {
  bias: -3.9,
  cosC: 1.92,
  cosB: 1.51,
  cosL: 3.69,
  noEmb: 0,
  cosT: 1.25,
  cosX: 1.47,
  contT: -0.21,
  entJ: -0.47,
  entShared: -1.26,
  entConf: -0.44,
  numShared: 0.87,
  numConf: -1.06,
  placeShared: 0.17,
  placeConf: 0,
  classShared: -0.34,
  classConf: -0.33,
  dt: -1.45,
  srcOverlap: -2.62,
  size: 1.85,
  xlang: 2.84,
  regionCross: 0.14,
  bestP: 2.77,
  relatedAny: -0.09,
  rareTok: 1.51,
  noAnchor: 1.68,
  noAnchorCos: 0.14,
};

export interface StoryFeatures {
  cosC: number | null;
  cosB: number | null;
  cosL: number | null;
  lf: PairFeatures;
  bf: PairFeatures;
  /** hours between the two nearest articles of the two stories */
  gapH: number;
  /** hours between the first publications */
  firstGapH: number;
  srcShared: number;
  sizeSum: number;
  langSame: boolean;
  /** both leads belong to one recurring format and share no distinctive token (province, team, sign): another slot */
  seriesSlotConf: boolean;
  /** recurring format both leads (or best pair) share, if any */
  seriesId: string | null;
  /** a reading that changes through the day (traffic on either side; weather / rates on both) */
  timeOfDay: boolean;
  /** distinct title tokens shared by the two leads whose normalised idf is >= STORY_PARAMS.slotRareIdf */
  rareShared: number;
  /** highest article-level model probability over the compared article pairs */
  bestP: number;
  relatedAny: boolean;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const map = (c: number | null, lo: number) => (c === null ? 0 : clamp01((c - lo) / (1 - lo)));

/** Best article pair (embedding cosine when both have vectors, else the lexical text cosine) of two stories. */
function bestPair(a: StoryRep, b: StoryRep, idf: Idf): { x: Doc; y: Doc } {
  let best: { x: Doc; y: Doc } = { x: a.lead, y: b.lead };
  let bestScore = -1;
  for (const x of a.docs)
    for (const y of b.docs) {
      const s =
        x.vec && y.vec && x.vec.length === y.vec.length
          ? dot(x.vec, y.vec)
          : pairFeatures(x, y, idf).cosX * 0.9;
      if (s > bestScore) {
        bestScore = s;
        best = { x, y };
      }
    }
  return best;
}

export function storyFeatures(a: StoryRep, b: StoryRep, idf: Idf): StoryFeatures {
  const lf = pairFeatures(a.lead, b.lead, idf);
  const bp = bestPair(a, b, idf);
  const bf = bp.x === a.lead && bp.y === b.lead ? lf : pairFeatures(bp.x, bp.y, idf);
  let gap = Number.POSITIVE_INFINITY;
  let bestP = 0;
  let relatedAny = false;
  for (const x of a.docs)
    for (const y of b.docs) {
      gap = Math.min(gap, Math.abs(x.t - y.t));
      const d = decidePair(x, y, idf);
      if (d.p > bestP) bestP = d.p;
      if (d.verdict === "related") relatedAny = true;
    }
  const rareCount = (x: Doc, y: Doc) => {
    let n = 0;
    for (const t of x.tset) if (y.tset.has(t) && idf.idf(t) >= STORY_PARAMS.slotRareIdf) n++;
    return n;
  };
  const rareShared = (x: Doc, y: Doc) => rareCount(x, y) > 0;
  const seriesSlotConf =
    (lf.seriesSame && !lf.mktSeriesSame && lf.placeShared === 0 && !rareShared(a.lead, b.lead)) ||
    (bf.seriesSame && !bf.mktSeriesSame && bf.placeShared === 0 && !rareShared(bp.x, bp.y));
  let srcShared = 0;
  for (const s of a.sources) if (b.sources.has(s)) srcShared++;
  return {
    cosC:
      a.centroid && b.centroid && a.centroid.length === b.centroid.length
        ? dot(a.centroid, b.centroid)
        : null,
    cosB: bf.embCos,
    cosL: lf.embCos,
    lf,
    bf,
    gapH: gap / 3_600_000,
    firstGapH: Math.abs(a.first - b.first) / 3_600_000,
    srcShared,
    sizeSum: a.n + b.n,
    langSame: a.lead.lang === b.lead.lang,
    seriesSlotConf,
    seriesId: lf.seriesSame ? a.lead.series : bf.seriesSame ? bp.x.series : null,
    timeOfDay:
      [a.lead, b.lead, bp.x, bp.y].some((d) => d.series === "traffic-density") ||
      (lf.seriesSame && TIME_OF_DAY_SERIES.has(a.lead.series ?? "")) ||
      (bf.seriesSame && TIME_OF_DAY_SERIES.has(bp.x.series ?? "")),
    rareShared: Math.max(rareCount(a.lead, b.lead), rareCount(bp.x, bp.y)),
    bestP,
    relatedAny,
  };
}

export function storyVec(f: StoryFeatures): StoryVec {
  const { lf, bf } = f;
  const emb = f.cosC !== null;
  return {
    bias: 1,
    cosC: map(f.cosC, 0.6),
    cosB: map(f.cosB, 0.6),
    cosL: map(f.cosL, 0.6),
    noEmb: emb ? 0 : 1,
    cosT: Math.max(lf.cosT, bf.cosT),
    cosX: Math.max(lf.cosX, bf.cosX),
    contT: Math.max(lf.contT, bf.contT),
    entJ: Math.max(lf.entJ, bf.entJ),
    entShared: Math.min(Math.max(lf.entSharedW, bf.entSharedW), 3) / 3,
    entConf: f.langSame && lf.entConf && bf.entConf ? 1 : 0,
    numShared: lf.numShared > 0 || bf.numShared > 0 ? 1 : 0,
    numConf: lf.numConf && bf.numConf && !(lf.numNear || bf.numNear) ? 1 : 0,
    placeShared: lf.placeShared > 0 || bf.placeShared > 0 ? 1 : 0,
    placeConf: f.langSame && lf.placeConf && bf.placeConf ? 1 : 0,
    classShared: lf.classShared.length > 0 || bf.classShared.length > 0 ? 1 : 0,
    classConf: lf.classConf && bf.classConf ? 1 : 0,
    dt: Math.min(f.gapH, 36) / 36,
    srcOverlap: f.srcShared > 0 ? 1 : 0,
    size: Math.min(Math.log2(Math.max(2, f.sizeSum)), 5) / 5,
    xlang: f.langSame ? 0 : 1,
    regionCross: lf.regionRel === "same" ? 0 : 1,
    bestP: f.bestP,
    relatedAny: f.relatedAny ? 1 : 0,
    rareTok: Math.min(f.rareShared, 3) / 3,
    // same language, nothing lexical in common (no shared name, number, place or distinctive word): embeddings alone
    noAnchor:
      f.langSame &&
      f.rareShared === 0 &&
      lf.entShared + bf.entShared === 0 &&
      lf.numShared + bf.numShared === 0 &&
      lf.placeShared + bf.placeShared === 0
        ? 1
        : 0,
    noAnchorCos:
      f.langSame &&
      f.rareShared === 0 &&
      lf.entShared + bf.entShared === 0 &&
      lf.numShared + bf.numShared === 0 &&
      lf.placeShared + bf.placeShared === 0
        ? map(f.cosC, 0.6)
        : 0,
  };
}

export function storyLogit(f: StoryFeatures, w: StoryWeights = STORY_WEIGHTS): number {
  const v = storyVec(f);
  let z = 0;
  for (const k of STORY_FEATURES) z += w[k] * v[k];
  return z;
}

/**
 * Strict vetoes: facts that make two stories different reports whatever the score says. Counts (units / counted
 * objects), calendar dates, direction of a move, recurring-format slot or day, market-session slot, different named
 * places / strong named entities (same language only: names are not comparable across languages), the time window,
 * and, for TR vs EN twins, a very high embedding cosine on both centroid and best article pair.
 */
const TIME_OF_DAY_SERIES = new Set(["weather-daily", "fx-gold"]);
/** Formats whose unit is the calendar day (not the time of day): two items naming the same date are one item. */
const DAY_SERIES = new Set(["live-match", "lottery", "school-closure", "front-pages", "prayer-duty"]);
/** Recurring-format items of one day: same explicit date, or (matches) the same fixture - >= 4 rare shared words - within 24 h. */
const sameDayItem = (f: StoryFeatures) =>
  f.seriesId !== null &&
  DAY_SERIES.has(f.seriesId) &&
  (f.lf.dateShared > 0 ||
    f.bf.dateShared > 0 ||
    (f.seriesId === "live-match" && f.rareShared >= 4 && f.gapH <= 24));

export function storyVeto(f: StoryFeatures): string | null {
  if (f.cosC === null) return "no-embedding";
  if (f.gapH > STORY_PARAMS.maxGapH) return "window";
  const { lf, bf } = f;
  const any = (g: (x: PairFeatures) => boolean) => g(lf) || g(bf);
  // counts conflict in the lead view AND in the best-article view (a story may carry both facts: "8 gözaltı" and "3 tutuklama")
  if (lf.unitConf && bf.unitConf) return "count-unit";
  if (lf.objConf && bf.objConf) return "count-object";
  if (any((x) => x.dateConf)) return "date-conflict";
  if (any((x) => x.dirConf)) return "direction";
  if (any((x) => x.slotConf)) return "session-slot";
  if (f.seriesSlotConf || any((x) => x.gameConf)) return "series-slot";
  if (any((x) => x.seriesSame && x.dtHours > 10) && !sameDayItem(f)) return "series-day";
  // readings that change through the day (traffic, weather, rates): morning and evening are separate items
  if (f.timeOfDay && f.firstGapH > 6) return "series-day";
  if (f.langSame) {
    if (lf.placeConf && bf.placeConf) return "place";
    if (lf.entConfW >= STORY_PARAMS.entConfW && bf.entConfW >= STORY_PARAMS.entConfW) return "entity";
    if (lf.tClassConf && bf.tClassConf) {
      const specific = (x: PairFeatures) => !x.classShared.some((c) => SPECIFIC_CLASSES.has(c));
      if (specific(lf) && specific(bf)) return "event-class";
    }
  } else if ((f.cosC ?? 0) < STORY_PARAMS.xlCosC || (f.cosB ?? 0) < STORY_PARAMS.xlCosJudge) {
    return "cross-language-weak";
  }
  return null;
}

export type StoryVerdict = "merge" | "judge" | "apart";

export interface StoryDecision {
  p: number;
  verdict: StoryVerdict;
  veto: string | null;
  f: StoryFeatures;
}

export function decideStories(
  a: StoryRep,
  b: StoryRep,
  idf: Idf,
  w: StoryWeights = STORY_WEIGHTS,
  params: { merge?: number; judgeLo?: number } = {},
): StoryDecision {
  const f = storyFeatures(a, b, idf);
  const veto = storyVeto(f);
  const p = sigmoid(storyLogit(f, w));
  const merge = params.merge ?? STORY_PARAMS.merge;
  const lo = params.judgeLo ?? STORY_PARAMS.judgeLo;
  if (veto) return { p, verdict: "apart", veto, f };
  const weakXl = !f.langSame && ((f.cosB ?? 0) < STORY_PARAMS.xlCos || (f.cosC ?? 0) < STORY_PARAMS.xlCos);
  return { p, verdict: p >= merge && !weakXl ? "merge" : p >= lo ? "judge" : "apart", veto: null, f };
}

// ---- fitting ------------------------------------------------------------------------------------------------------

export interface StoryExample {
  x: StoryVec;
  y: 0 | 1;
  w?: number;
}

/** Deterministic batch-gradient logistic regression with L2 on everything but the bias. */
export function fitStoryLogistic(
  data: StoryExample[],
  opts: { iters?: number; lr?: number; l2?: number } = {},
): StoryWeights {
  const iters = opts.iters ?? 8000;
  const lr = opts.lr ?? 0.3;
  const l2 = opts.l2 ?? 0.0005;
  const w = Object.fromEntries(STORY_FEATURES.map((k) => [k, 0])) as StoryWeights;
  const total = data.reduce((s, d) => s + (d.w ?? 1), 0);
  for (let it = 0; it < iters; it++) {
    const g = Object.fromEntries(STORY_FEATURES.map((k) => [k, 0])) as Record<string, number>;
    for (const d of data) {
      let z = 0;
      for (const k of STORY_FEATURES) z += w[k] * d.x[k];
      const err = (sigmoid(z) - d.y) * (d.w ?? 1);
      for (const k of STORY_FEATURES) g[k] = (g[k] ?? 0) + err * d.x[k];
    }
    for (const k of STORY_FEATURES)
      w[k] = Math.max(-20, Math.min(20, w[k] - lr * ((g[k] ?? 0) / total + (k === "bias" ? 0 : l2 * w[k]))));
  }
  return w;
}

/** Folded text of a story's lead headline (admin lists, logs). */
export const headlineOf = (r: StoryRep): string => foldTr(r.title);
