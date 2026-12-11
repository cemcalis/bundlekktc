import { DEDUPE_PARAMS } from "../dedupe/model";

/**
 * Clustering parameters. The pair model itself lives in modules/dedupe (features.ts, model.ts); the numbers here
 * are the story-level policy on top of it. Guarded by test/cluster/* and the labelled-pair eval
 * (`pnpm --filter @ada/api dedupe:eval`). Change with care and re-run the eval.
 */
export const CLUSTER_PARAMS = {
  /** Candidate window around an article's publish time. */
  windowMs: DEDUPE_PARAMS.windowMs,
  /** Pair probability that makes two articles "the same story". */
  threshold: DEDUPE_PARAMS.same,
  /** Pair probability above which two stories bridged by one article are merged outright. */
  mergeP: 0.92,
  /** Candidate must share at least this many distinct terms with the article. */
  minSharedTerms: 2,
  /** Stories at least this big (articles) need two independent 'same' links, or one very strong (>= bigStrongP). */
  bigStory: 6,
  bigStrongP: 0.93,
  /** Compare an article with at most this many members of a story (the nearest in time). */
  maxCompare: 60,
  /** Postings longer than this carry no signal. */
  maxPosting: 400,
  /** Articles an updated story may absorb as developments through the related path (0 = never). */
  relatedSupport: 0,
  /** Semantic candidates: nearest embedding neighbours (cosine >= annMinCos) added to the lexical candidate stories. */
  annK: 8,
  annMinCos: 0.6,
  /** A cached judge verdict "different" downgrades a model merge that sits inside the judge band (set by calibration). */
  judgeVetoesSame: false,
  /**
   * Witness rule (off at 0): when > 0 a merge supported only by the embedding joins a story at this probability, with
   * two such witnesses, or via the judge. Measured on the 9,575-article replay it cost recall (0.82 -> 0.77) and added
   * suspects (32 -> 38) without removing a false merge, so it ships disabled; kept as a knob for experiments.
   */
  embStrongP: 0,
} as const;
