import { foldTr } from "@ada/shared";
import { isStop, numbersOf, placesOf, stem, stemEn, tokenize } from "../cluster/text";
import { creditOf } from "./credit";
import {
  countFactsOf,
  countUnitConflict,
  datesOf,
  eventClasses,
  hasMarketWord,
  lotteryGame,
  MARKET_SESSION_H,
  type MarketSlot,
  marketSlot,
  seriesOf,
} from "./events";
import { type CapLexicon, entityStems } from "./lexicon";
import { minhash, minhashJaccard } from "./minhash";
import { numberWordsToDigits, objectCountConflict, objectCountsOf } from "./numwords";
import { containment, hamming64, jaccardSets, shingleSet, simhash } from "./shingle";
import { imageKey, urlKey } from "./url";
import { dot, vecRegistry } from "./vec";

/** Everything the pair model needs about one article; built once, reused for every comparison. */
export interface DocInput {
  id: string;
  lang: string;
  region: string;
  /** epoch ms */
  publishedAt: number;
  title: string;
  excerpt: string;
  sourceId?: string;
  url?: string | null;
  author?: string | null;
  imageUrl?: string | null;
  /** unit embedding of title + lead (bge-m3), when one is stored */
  vec?: Float32Array | null;
}

export interface Doc {
  id: string;
  lang: string;
  region: string;
  t: number;
  sourceId: string;
  urlKey: string | null;
  credit: string | null;
  imgKey: string | null;
  titleToks: string[];
  /** distinct title / title+excerpt terms */
  tset: Set<string>;
  xset: Set<string>;
  /** sublinear tf vectors (title counts double in `xvec`) */
  tvec: Map<string, number>;
  xvec: Map<string, number>;
  nums: Set<string>;
  places: Set<string>;
  ents: Set<string>;
  /** word 3-gram shingles of the excerpt (empty when the excerpt is shorter than 8 words) */
  sh: Set<number>;
  exWords: number;
  sim: bigint;
  shouted: boolean;
  /** character 4-grams of the folded title / of title + first 160 excerpt characters */
  cgT: Set<number>;
  cgX: Set<number>;
  classes: Set<string>;
  /** event classes of the HEADLINE alone (the lead may belong to another article in a feed mix-up) */
  tclasses: Set<string>;
  series: string | null;
  /** slot of a market-session report ("güne başladı" / "günü tamamladı" / price line), null = not a market report */
  mkt: MarketSlot | null;
  /** the headline names a market (dollar, gold, stock exchange ...) even when it is no plain session report */
  mktW: boolean;
  /** lottery draw named in the headline (sayisal / cilgin-sayisal / sans ...) */
  game: string | null;
  dates: Set<string>;
  /** direction of a move announced by the headline ("yükseldi" up, "düştü" down); null = none or both */
  dir: "up" | "down" | null;
  /** folded headline with site suffixes ("- Son Dakika Haberleri") removed; equal keys = the same headline */
  tkey: string;
  tkeyWords: number;
  /** count facts of the headline per unit ("2 ölü" -> dead: {2}) */
  counts: Map<string, Set<string>>;
  /** counted objects of the headline ("5 tanker" -> tanker: {5}); number words normalised */
  objCounts: Map<string, Set<string>>;
  /** MinHash of the excerpt's word bigrams (null when the lead is shorter than 10 words) */
  mh: Int32Array | null;
  /** unit embedding of headline + lead (null = not embedded: the pair model falls back to algorithmic weights) */
  vec: Float32Array | null;
}

export const MIN_SHINGLE_WORDS = 8;

function tf(tokens: string[], weight: number, into: Map<string, number>) {
  const counts = new Map<string, number>();
  for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1);
  for (const [t, c] of counts) into.set(t, (into.get(t) ?? 0) + weight * (1 + Math.log(c)));
}

const UP_STEMS = ["yuksel", "yukselis", "artis", "artti", "artar", "arttir", "tirman", "zamlan"];
const DOWN_STEMS = ["dusus", "dustu", "duser", "dusuyor", "dusur", "gerile", "azald", "azalis"];
/** Market-style headlines state a direction; opposite directions are never one report (day-end price items). */
export function headlineDirection(title: string): "up" | "down" | null {
  const words = foldTr(title)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const up = words.some((w) => UP_STEMS.some((s) => w.startsWith(s)));
  const down = words.some((w) => DOWN_STEMS.some((s) => w.startsWith(s)));
  return up === down ? null : up ? "up" : "down";
}

/** Words of the excerpt, folded, WITHOUT stemming or stop-word removal (so wire copy matches verbatim). */
function plainWords(text: string): string[] {
  return foldTr(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0);
}

function charGrams(text: string, n = 4): Set<number> {
  const s = ` ${foldTr(text)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
  const out = new Set<number>();
  for (let i = 0; i + n <= s.length; i++) {
    let h = 5381;
    for (let j = i; j < i + n; j++) h = ((h << 5) + h + s.charCodeAt(j)) | 0;
    out.add(h);
  }
  return out;
}

const SITE_SUFFIX =
  /\s+[-–—|]\s+[^-–—|]*(?:son dakika|haberleri|haberler|gazetesi|\.com|\.net|\.org|\btv\b|\bhaber\b)[^-–—|]*$/i;
/** Headline identity key: folded, punctuation-free, site suffix removed. */
export function titleKey(title: string): string {
  const t = title.replace(SITE_SUFFIX, "");
  return foldTr(t)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function buildDoc(a: DocInput, lex?: CapLexicon): Doc {
  const titleToks = tokenize(a.title, a.lang);
  const exToks = tokenize(a.excerpt, a.lang);
  const tvec = new Map<string, number>();
  tf(titleToks, 1, tvec);
  const xvec = new Map<string, number>();
  tf(titleToks, 2, xvec);
  tf(exToks, 1, xvec);
  const exWords = plainWords(a.excerpt);
  const dateless = datesOf(a.title);
  const titleDigits = numberWordsToDigits(foldTr(a.title), a.lang);
  const shouted = /[\p{Lu}]/u.test(a.title) && a.title === a.title.toLocaleUpperCase("tr-TR");
  return {
    id: a.id,
    lang: a.lang,
    region: a.region,
    t: a.publishedAt,
    sourceId: a.sourceId ?? "",
    urlKey: urlKey(a.url),
    credit: creditOf(a.author, a.excerpt, a.title),
    imgKey: imageKey(a.imageUrl),
    titleToks,
    tset: new Set(titleToks),
    xset: new Set([...titleToks, ...exToks]),
    tvec,
    xvec,
    nums: numbersOf(numberWordsToDigits(dateless.rest, a.lang).replace(/\b(19|20)\d\d\b/g, " ")),
    places: placesOf(a.title),
    ents: entityStems(a.title, {
      ...(lex ? { lexicon: lex } : {}),
      stem: a.lang === "en" ? stemEn : stem,
      stop: isStop,
    }),
    sh: exWords.length >= MIN_SHINGLE_WORDS ? shingleSet(exWords, 3) : new Set(),
    exWords: exWords.length,
    sim: simhash(exWords.length >= MIN_SHINGLE_WORDS ? exWords : plainWords(a.title), 2),
    shouted,
    cgT: charGrams(a.title),
    cgX: charGrams(`${a.title} ${a.excerpt.slice(0, 160)}`),
    classes: eventClasses(a.title, a.excerpt),
    tclasses: eventClasses(a.title),
    series: seriesOf(a.title),
    mkt: marketSlot(a.title),
    mktW: hasMarketWord(a.title),
    game: lotteryGame(a.title),
    dates: dateless.dates,
    dir: headlineDirection(a.title),
    tkey: titleKey(a.title),
    tkeyWords: titleKey(a.title).split(" ").filter(Boolean).length,
    counts: countFactsOf(titleDigits),
    objCounts: objectCountsOf(titleDigits),
    mh: minhash(exWords),
    vec: a.vec ?? vecRegistry.get(a.id) ?? null,
  };
}

/**
 * Document frequencies over the clustering window with a prior of `prior` imaginary documents so tiny batches are
 * not noisy. idf is normalised to roughly [0, 1] so features keep their scale when the corpus grows.
 */
export class Idf {
  private df = new Map<string, number>();
  private n = 0;
  constructor(private prior = 200) {}
  get size() {
    return this.n;
  }
  add(d: Doc): void {
    this.n++;
    for (const t of d.xset) this.df.set(t, (this.df.get(t) ?? 0) + 1);
  }
  remove(d: Doc): void {
    this.n--;
    for (const t of d.xset) this.df.set(t, (this.df.get(t) ?? 1) - 1);
  }
  dfOf(t: string): number {
    return this.df.get(t) ?? 0;
  }
  idf = (t: string): number => {
    const N = this.n + this.prior;
    return Math.log(1 + N / ((this.df.get(t) ?? 0) + 1)) / Math.log(1 + N);
  };
}

function cosine(a: Map<string, number>, b: Map<string, number>, idf: (t: string) => number): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [t, w] of a) {
    const i = idf(t);
    const x = w * i;
    na += x * x;
    const wb = b.get(t);
    if (wb !== undefined) dot += x * wb * i;
  }
  for (const [t, w] of b) {
    const x = w * idf(t);
    nb += x * x;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

const sumIdf = (s: Iterable<string>, idf: (t: string) => number) => {
  let x = 0;
  for (const t of s) x += idf(t);
  return x;
};

export interface PairFeatures {
  cosT: number;
  cosX: number;
  /** idf-weighted containment of the smaller title in the larger */
  contT: number;
  contX: number;
  shJ: number;
  shC: number;
  /** distinct shared terms whose corpus df is <= 2 (rare coincidences) */
  rare: number;
  sharedTitle: number;
  numShared: number;
  numConf: boolean;
  /** numbers differ, but two of them are within 6 % of each other (90 vs 89 %, a rounded or revised figure) */
  numNear: boolean;
  placeShared: number;
  placeConf: boolean;
  entShared: number;
  entSharedW: number;
  entConfW: number;
  /** idf-weighted Jaccard of the headline entities (0 when either side names none): graded entity-set agreement */
  entJ: number;
  /** both sides name entities, but the sets are only partly the same (some shared, some distinctive on each side) */
  entMix: boolean;
  /** both sides name entities, none in common */
  entConf: boolean;
  dtHours: number;
  sameSource: boolean;
  sameCredit: boolean;
  sameUrl: boolean;
  sameImage: boolean;
  simDist: number;
  cngT: number;
  cngX: number;
  classShared: string[];
  classConf: boolean;
  /** the two HEADLINES announce different kinds of event (a crash vs a strike), whatever the leads say */
  tClassConf: boolean;
  seriesSame: boolean;
  /** same recurring format but a different variable slot (province, match, sign ...) */
  seriesConf: boolean;
  /** a market-format series (rates, session reports) where both items are the same session of the same day: the template is the item, not a variable slot */
  mktSeriesSame: boolean;
  /** two different lottery draws */
  gameConf: boolean;
  dateConf: boolean;
  /** explicit calendar dates both headlines name and agree on */
  dateShared: number;
  /** market-session reports of different slots (opening vs day-end): other items of one day */
  slotConf: boolean;
  /** both are market-session reports and more than MARKET_SESSION_H hours apart: another session / day */
  mktGap: boolean;
  /** the headlines announce opposite moves ("günü yükselişle tamamladı" vs "düşüşle"): another day's report */
  dirConf: boolean;
  /** different kinds of counts, no shared unit or number ("2 ölü" vs "3 yaralı") */
  unitConf: boolean;
  /** same counted object, different counts ("1 tanker" vs "5 tanker") */
  objConf: boolean;
  /** MinHash estimate of the Jaccard similarity of the two leads (0 when either is too short) */
  mhJ: number;
  /** embedding cosine (null when either side has no vector) */
  embCos: number | null;
  langSame: boolean;
  regionRel: "same" | "cross" | "far";
}

const numVal = (s: string): number => Number.parseFloat(s.replace(/\./g, "").replace(",", "."));
function numbersNear(a: Set<string>, b: Set<string>): boolean {
  for (const x of a)
    for (const y of b) {
      const u = numVal(x);
      const v = numVal(y);
      // small counts are exact facts (18 vs 19 provinces): the rounding tolerance only applies to figures >= 100
      if (u >= 100 && v >= 100 && Math.abs(u - v) / Math.max(u, v) <= 0.06) return true;
    }
  return false;
}

const regionRel = (a: string, b: string): "same" | "cross" | "far" => {
  if (a === b) return "same";
  const s = new Set([a, b]);
  return s.has("kktc") && s.has("world") ? "far" : "cross";
};

export function pairFeatures(a: Doc, b: Doc, idf: Idf): PairFeatures {
  const f = idf.idf;
  const shared = (x: Set<string>, y: Set<string>) => {
    const out: string[] = [];
    const [s, l] = x.size <= y.size ? [x, y] : [y, x];
    for (const t of s) if (l.has(t)) out.push(t);
    return out;
  };
  const tShared = shared(a.tset, b.tset);
  const xShared = shared(a.xset, b.xset);
  const ta = sumIdf(a.tset, f);
  const tb = sumIdf(b.tset, f);
  const xa = sumIdf(a.xset, f);
  const xb = sumIdf(b.xset, f);
  const placesShared = shared(a.places, b.places).length;
  const entsShared = shared(a.ents, b.ents);
  const entSharedW = sumIdf(entsShared, f);
  const onlyA = [...a.ents].filter((e) => !b.ents.has(e));
  const onlyB = [...b.ents].filter((e) => !a.ents.has(e));
  const numShared = shared(a.nums, b.nums).length;
  const mktSeriesSame =
    (a.series === "market-open" || a.series === "fx-gold") &&
    a.series === b.series &&
    a.mkt !== null &&
    b.mkt !== null &&
    (a.mkt === b.mkt || a.mkt === "quote" || b.mkt === "quote") &&
    Math.abs(a.t - b.t) / 3_600_000 <= MARKET_SESSION_H;
  const onlyTitleA = [...a.tset].filter((t) => !b.tset.has(t));
  const onlyTitleB = [...b.tset].filter((t) => !a.tset.has(t));
  return {
    cosT: cosine(a.tvec, b.tvec, f),
    cosX: cosine(a.xvec, b.xvec, f),
    contT: ta > 0 && tb > 0 ? sumIdf(tShared, f) / Math.min(ta, tb) : 0,
    contX: xa > 0 && xb > 0 ? sumIdf(xShared, f) / Math.min(xa, xb) : 0,
    shJ: jaccardSets(a.sh, b.sh),
    shC: containment(a.sh, b.sh),
    rare: xShared.filter((t) => idf.dfOf(t) <= 2).length,
    sharedTitle: tShared.length,
    numShared,
    numConf: a.nums.size > 0 && b.nums.size > 0 && numShared === 0,
    numNear: a.nums.size > 0 && b.nums.size > 0 && numShared === 0 && numbersNear(a.nums, b.nums),
    placeShared: placesShared,
    placeConf: a.places.size > 0 && b.places.size > 0 && placesShared === 0,
    entShared: entsShared.length,
    entSharedW,
    entJ:
      a.ents.size > 0 && b.ents.size > 0
        ? entSharedW / Math.max(1e-9, entSharedW + sumIdf(onlyA, f) + sumIdf(onlyB, f))
        : 0,
    entMix: entsShared.length > 0 && onlyA.length > 0 && onlyB.length > 0,
    entConfW: entsShared.length === 0 ? Math.min(sumIdf(onlyA, f), sumIdf(onlyB, f)) : 0,
    entConf: a.ents.size > 0 && b.ents.size > 0 && entsShared.length === 0,
    dtHours: Math.abs(a.t - b.t) / 3_600_000,
    sameSource: a.sourceId !== "" && a.sourceId === b.sourceId,
    sameCredit: a.credit !== null && a.credit === b.credit,
    sameUrl: a.urlKey !== null && a.urlKey === b.urlKey,
    sameImage: a.imgKey !== null && a.imgKey === b.imgKey,
    simDist: hamming64(a.sim, b.sim),
    cngT: jaccardSets(a.cgT, b.cgT),
    cngX: jaccardSets(a.cgX, b.cgX),
    classShared: shared(a.classes, b.classes),
    seriesSame: a.series !== null && a.series === b.series,
    mktSeriesSame,
    gameConf: a.game !== null && b.game !== null && a.game !== b.game,
    seriesConf:
      (a.game !== null && b.game !== null && a.game !== b.game) ||
      (a.series !== null &&
        a.series === b.series &&
        !mktSeriesSame &&
        sumIdf(onlyTitleA, f) >= 0.25 &&
        sumIdf(onlyTitleB, f) >= 0.25),
    dateShared: shared(a.dates, b.dates).length,
    dateConf: a.dates.size > 0 && b.dates.size > 0 && shared(a.dates, b.dates).length === 0,
    dirConf: a.dir !== null && b.dir !== null && a.dir !== b.dir,
    slotConf: a.mkt !== null && b.mkt !== null && a.mkt !== "quote" && b.mkt !== "quote" && a.mkt !== b.mkt,
    // a session report of day 1 never joins a market item of day 2, even one that names no slot ("Aralık ayının ilk rakamları")
    mktGap:
      (a.mkt !== null || b.mkt !== null) &&
      a.mktW &&
      b.mktW &&
      Math.abs(a.t - b.t) / 3_600_000 > MARKET_SESSION_H,
    tClassConf: a.tclasses.size > 0 && b.tclasses.size > 0 && shared(a.tclasses, b.tclasses).length === 0,
    classConf: a.classes.size > 0 && b.classes.size > 0 && shared(a.classes, b.classes).length === 0,
    unitConf: countUnitConflict(a.counts, b.counts),
    objConf: objectCountConflict(a.objCounts, b.objCounts),
    mhJ: minhashJaccard(a.mh, b.mh),
    embCos: a.vec && b.vec && a.vec.length === b.vec.length ? dot(a.vec, b.vec) : null,
    langSame: a.lang === b.lang,
    regionRel: regionRel(a.region, b.region),
  };
}
