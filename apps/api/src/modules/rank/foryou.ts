export interface ForYouProfile {
  followSources: ReadonlySet<string>;
  followTopics: ReadonlySet<string>;
  followDistricts: ReadonlySet<string>;
  /** followed categories (interest chips follow categories) */
  followCategories?: ReadonlySet<string>;
  mutedSources: ReadonlySet<string>;
  mutedTopics: ReadonlySet<string>;
  mutedCategories: ReadonlySet<string>;
  mutedDistricts: ReadonlySet<string>;
  /** 0..1 per category slug (derived from history/opens); missing = neutral 0.3 */
  categoryAffinity: Readonly<Record<string, number>>;
  /** preferred region (default kktc): other regions are down-weighted */
  region?: string;
}

export interface ForYouCandidate {
  id: string;
  category: string;
  region: string;
  heat: number;
  popularity: number;
  /** epoch ms of last article */
  lastAt: number;
  sourceIds: string[];
  leadSourceId: string;
  topics: string[];
  districts: string[];
}

export const emptyProfile = (): ForYouProfile => ({
  followSources: new Set(),
  followTopics: new Set(),
  followDistricts: new Set(),
  followCategories: new Set(),
  mutedSources: new Set(),
  mutedTopics: new Set(),
  mutedCategories: new Set(),
  mutedDistricts: new Set(),
  categoryAffinity: {},
});

export type ForYouReason = {
  kind:
    | "follow-source"
    | "follow-topic"
    | "follow-category"
    | "follow-district"
    | "affinity"
    | "popular"
    | "latest";
  ref: string | null;
};

/** True when the profile hides the candidate (muted category/topic/district, or ALL its sources muted). */
export function isMuted(c: ForYouCandidate, p: ForYouProfile): boolean {
  if (p.mutedCategories.has(c.category)) return true;
  if (c.topics.some((t) => p.mutedTopics.has(t))) return true;
  if (c.districts.some((d) => p.mutedDistricts.has(d))) return true;
  return c.sourceIds.length > 0 && c.sourceIds.every((s) => p.mutedSources.has(s));
}

/**
 * Score = recency/heat/popularity base, multiplied by follow and affinity boosts. Pure.
 * The reason is the boost that actually contributed the most (never a label for something that did not apply).
 */
export function scoreForYou(
  c: ForYouCandidate,
  p: ForYouProfile,
  now: number,
): { score: number; reason: ForYouReason } {
  const ageH = Math.max(0, now - c.lastAt) / 3_600_000;
  const recency = 0.5 ** (ageH / 10);
  const base = 0.45 * recency + 0.35 * (c.heat / 100) + 0.2 * Math.min(1, c.popularity / 6);
  let boost = 1;
  const contrib: { w: number; reason: ForYouReason }[] = [];
  const fs = c.sourceIds.find((s) => p.followSources.has(s));
  if (fs) {
    boost += 0.6;
    contrib.push({ w: 0.6, reason: { kind: "follow-source", ref: fs } });
  }
  const ft = c.topics.find((t) => p.followTopics.has(t));
  if (ft) {
    boost += 0.5;
    contrib.push({ w: 0.5, reason: { kind: "follow-topic", ref: ft } });
  }
  if (p.followCategories?.has(c.category)) {
    boost += 0.45;
    contrib.push({ w: 0.45, reason: { kind: "follow-category", ref: c.category } });
  }
  const fd = c.districts.find((d) => p.followDistricts.has(d));
  if (fd) {
    boost += 0.35;
    contrib.push({ w: 0.35, reason: { kind: "follow-district", ref: fd } });
  }
  const aff = 0.5 * ((p.categoryAffinity[c.category] ?? 0.3) - 0.3);
  boost += aff;
  // reading habits only explain the card when they are a clear signal (and no follow already does)
  if (aff >= 0.1) contrib.push({ w: aff, reason: { kind: "affinity", ref: c.category } });
  if (p.region && c.region !== p.region) boost *= 0.6;
  // a muted source among several only dents the score
  if (c.sourceIds.some((s) => p.mutedSources.has(s))) boost *= 0.8;
  contrib.sort((a, b) => b.w - a.w);
  const reason: ForYouReason =
    contrib[0]?.reason ?? (c.heat >= 60 ? { kind: "popular", ref: null } : { kind: "latest", ref: null });
  return { score: base * Math.max(0.2, boost), reason };
}

/** True when a follow or a reading habit lifted the candidate (used to keep exploration slots honest). */
const isPersonal = (r: ForYouReason) => r.kind !== "popular" && r.kind !== "latest";

export interface ForYouOptions {
  now: number;
  limit?: number;
  /** max consecutive stories of one category */
  maxRun?: number;
  /** diminishing factor for every already-picked story of the same category / lead source */
  categoryDecay?: number;
  sourceDecay?: number;
  topicDecay?: number;
  /** every Nth slot goes to the best non-personal story so a followed niche never forms a bubble (0 = off) */
  exploreEvery?: number;
}

/** Ranks candidates: filters mutes, then greedy selection with category/source diversity penalties. */
export function rankForYou(
  cands: ForYouCandidate[],
  profile: ForYouProfile,
  o: ForYouOptions,
): { id: string; score: number; reason: ForYouReason }[] {
  const limit = o.limit ?? 50;
  const maxRun = o.maxRun ?? 2;
  const catDecay = o.categoryDecay ?? 0.88;
  const srcDecay = o.sourceDecay ?? 0.92;
  const topicDecay = o.topicDecay ?? 0.94;
  const personalised =
    profile.followSources.size + profile.followTopics.size + (profile.followCategories?.size ?? 0) > 0;
  const exploreEvery = o.exploreEvery ?? (personalised ? 6 : 0);
  const pool = cands
    .filter((c) => !isMuted(c, profile))
    .map((c) => ({ c, ...scoreForYou(c, profile, o.now) }));
  const out: { id: string; score: number; reason: ForYouReason }[] = [];
  const cat = new Map<string, number>();
  const src = new Map<string, number>();
  const top = new Map<string, number>();
  let run = { category: "", n: 0 };
  while (out.length < limit && pool.length > 0) {
    let bestIdx = -1;
    let best = -1;
    let explore = exploreEvery > 0 && out.length % exploreEvery === exploreEvery - 1;
    if (explore && !pool.some((x) => !isPersonal(x.reason))) explore = false;
    for (let i = 0; i < pool.length; i++) {
      const it = pool[i] as (typeof pool)[number];
      if (run.category === it.c.category && run.n >= maxRun) continue;
      if (explore && isPersonal(it.reason)) continue;
      const adj =
        it.score *
        catDecay ** (cat.get(it.c.category) ?? 0) *
        srcDecay ** (src.get(it.c.leadSourceId) ?? 0) *
        topicDecay ** (top.get(it.c.topics[0] ?? "") ?? 0);
      if (
        adj > best ||
        (adj === best && bestIdx >= 0 && it.c.id < (pool[bestIdx] as (typeof pool)[number]).c.id)
      ) {
        best = adj;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) {
      // only same-category items remain: relax the run rule
      run = { category: "", n: 0 };
      continue;
    }
    const [picked] = pool.splice(bestIdx, 1) as [(typeof pool)[number]];
    out.push({ id: picked.c.id, score: best, reason: picked.reason });
    cat.set(picked.c.category, (cat.get(picked.c.category) ?? 0) + 1);
    src.set(picked.c.leadSourceId, (src.get(picked.c.leadSourceId) ?? 0) + 1);
    const t0 = picked.c.topics[0];
    if (t0) top.set(t0, (top.get(t0) ?? 0) + 1);
    run =
      run.category === picked.c.category
        ? { category: run.category, n: run.n + 1 }
        : { category: picked.c.category, n: 1 };
  }
  return out;
}
