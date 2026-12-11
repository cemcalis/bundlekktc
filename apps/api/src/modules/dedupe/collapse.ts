import type Database from "better-sqlite3";
import { windowIdf } from "../cluster/engine";
import { SPECIFIC_CLASSES } from "./events";
import { type Doc, Idf, type PairFeatures, pairFeatures } from "./features";
import { decideStories } from "./story-model";
import { loadStoryReps, type StoryRep, StoryRepCache } from "./story-reps";
import { dot } from "./vec";

/**
 * Feed-level "near-duplicate collapse": the last-mile safety net behind clustering and the story pass. When two stories
 * that are both about to be shown carry leads that are (almost) the same report - same language, within a day, a very
 * high embedding cosine (or, without vectors, near-identical headlines) and none of the strict vetoes fires - the later
 * one is hidden behind the winner instead of repeated. Nothing is merged or changed in the database; the pair is only
 * kept off the same screen / feed. Same vetoes as the story pass, higher bar than the merge.
 */
export const COLLAPSE_PARAMS = {
  maxGapH: 24,
  /** embedding cosine of the two lead articles from which a pair collapses */
  cos: 0.93,
  /** ... and the headlines must share this much (idf cosine) or a named entity / number / specific event class */
  cosT: 0.2,
  /** lexical-only path (no vectors): near-identical headlines */
  lexCosT: 0.82,
  lexMaxGapH: 12,
  /** cross-language twins need a stricter cosine and a shared number or entity */
  xlCos: 0.95,
} as const;

/** Facts that make two reports different whatever the similarity says (same list as the story pass). */
export function pairVeto(f: PairFeatures): string | null {
  if (f.unitConf) return "count-unit";
  if (f.objConf) return "count-object";
  if (f.dateConf) return "date-conflict";
  if (f.dirConf) return "direction";
  if (f.slotConf || f.mktGap) return "session";
  if (f.seriesConf || f.seriesSame) return "series";
  if (f.langSame && f.placeConf) return "place";
  if (f.langSame && f.entConfW >= 1.6) return "entity";
  if (f.numConf && !f.numNear && f.langSame) return "number";
  return null;
}

export function nearDuplicateFeatures(f: PairFeatures): { dup: boolean; why: string } {
  const no = (why: string) => ({ dup: false, why });
  if (f.sameUrl) return { dup: true, why: "same-url" };
  const veto = pairVeto(f);
  if (veto) return no(veto);
  if (f.dtHours > COLLAPSE_PARAMS.maxGapH) return no("window");
  if (f.embCos !== null) {
    const anchor = f.entShared >= 1 || f.numShared >= 1 || f.classShared.some((c) => SPECIFIC_CLASSES.has(c));
    if (!f.langSame) {
      return f.embCos >= COLLAPSE_PARAMS.xlCos && (f.numShared >= 1 || f.entShared >= 1)
        ? { dup: true, why: "cross-language-emb" }
        : no("language");
    }
    if (f.embCos >= COLLAPSE_PARAMS.cos && (f.cosT >= COLLAPSE_PARAMS.cosT || anchor))
      return { dup: true, why: "embedding" };
    return no("below");
  }
  if (
    f.langSame &&
    f.dtHours <= COLLAPSE_PARAMS.lexMaxGapH &&
    f.cosT >= COLLAPSE_PARAMS.lexCosT &&
    !f.numConf &&
    !f.placeConf
  )
    return { dup: true, why: "headline" };
  return no("below");
}

export function nearDuplicate(a: Doc, b: Doc, idf: Idf): { dup: boolean; why: string } {
  return nearDuplicateFeatures(pairFeatures(a, b, idf));
}

// ---- story-level collapse (what the feed builders use) -----------------------------------------------------------------

/** Story-model probability from which a story is hidden behind an already shown story (merge needs 0.95). */
export const COLLAPSE_P = 0.85;

const repCaches = new WeakMap<
  object,
  { lex: StoryRepCache; reps: Map<string, { sig: string; rep: StoryRep }> }
>();
const REP_CACHE_MAX = 3000;

/**
 * Story reps for the stories of one response, with a per-database cache keyed by (story id, updated_at). `duplicateOf`
 * answers: is this story the same event as one that is already on screen? Cheap: a centroid dot product gates the
 * full story decision, which only runs for the few near candidates.
 */
export class StoryCollapser {
  private shown: StoryRep[] = [];
  private shownIds = new Set<string>();
  private idf: Idf | null = null;
  constructor(
    private sqlite: Database.Database,
    private opts: { p?: number } = {},
  ) {}

  private cache() {
    let c = repCaches.get(this.sqlite);
    if (!c) {
      c = { lex: new StoryRepCache(), reps: new Map() };
      repCaches.set(this.sqlite, c);
    }
    return c;
  }

  /** Rep of a visible story (cached); null when the story or its lead is gone. */
  repOf(storyId: string): StoryRep | null {
    const c = this.cache();
    const row = this.sqlite.prepare("SELECT updated_at AS u FROM stories WHERE id = ?").get(storyId) as
      | { u: string }
      | undefined;
    if (!row) return null;
    const hit = c.reps.get(storyId);
    if (hit && hit.sig === row.u) return hit.rep;
    const { reps } = loadStoryReps({ sqlite: this.sqlite }, { ids: [storyId], cache: c.lex });
    const rep = reps[0] ?? null;
    if (!rep) return null;
    if (c.reps.size >= REP_CACHE_MAX) c.reps.clear();
    c.reps.set(storyId, { sig: row.u, rep });
    return rep;
  }

  private idfFor(): Idf {
    if (this.idf) return this.idf;
    const w = windowIdf({ sqlite: this.sqlite });
    if (w) {
      this.idf = w;
      return w;
    }
    const local = new Idf();
    for (const r of this.shown) local.add(r.lead);
    return local;
  }

  /** Register a story as shown (no comparison). */
  adopt(storyId: string): void {
    if (this.shownIds.has(storyId)) return;
    const rep = this.repOf(storyId);
    if (!rep) return;
    this.shownIds.add(storyId);
    this.shown.push(rep);
  }

  /** The already shown story this one duplicates, or null. Does not register the story. */
  duplicateOf(storyId: string): { winner: string; p: number } | null {
    const rep = this.repOf(storyId);
    if (!rep || this.shown.length === 0) return null;
    const threshold = this.opts.p ?? COLLAPSE_P;
    const idf = this.idfFor();
    for (const o of this.shown) {
      if (o.id === rep.id) continue;
      if (Math.abs(o.first - rep.first) > 36 * 3_600_000) continue;
      if (rep.centroid && o.centroid) {
        if (dot(rep.centroid, o.centroid) < 0.7) continue;
        const d = decideStories(o, rep, idf, undefined, { merge: threshold });
        if (!d.veto && d.verdict === "merge") return { winner: o.id, p: d.p };
      } else if (nearDuplicate(o.lead, rep.lead, idf).dup) {
        return { winner: o.id, p: 1 };
      }
    }
    return null;
  }
}
