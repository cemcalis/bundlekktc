/**
 * Pure ranking functions. Constants are documented here and covered by test/rank.
 *
 * heat (0-100) = 100 * (1 - exp(-raw * decay / HEAT_SCALE))
 *   raw   = SOURCE_COEF * (sum of distinct source weights)^SOURCE_EXP + VELOCITY_COEF * (distinct sources that
 *           first reported inside the last VELOCITY_WINDOW_MIN minutes)
 *   decay = 0.5 ^ (hours since the story's last article / HEAT_HALF_LIFE_H)
 * A fresh single-source story sits around 20; five weighty sources inside an hour approach 80.
 */
export const RANK_PARAMS = {
  HEAT_HALF_LIFE_H: 8,
  HEAT_SCALE: 40,
  SOURCE_COEF: 14,
  SOURCE_EXP: 0.85,
  VELOCITY_COEF: 5,
  VELOCITY_WINDOW_MIN: 90,
  POPULARITY_HALF_LIFE_H: 24,
  /** Breaking: >= MIN_SOURCES distinct sources whose first reports fall inside WINDOW_MIN. */
  BREAKING_MIN_SOURCES: 3,
  BREAKING_WINDOW_MIN: 30,
  BREAKING_MIN_WEIGHT_SUM: 1.8,
  /** Agency/official fast path: 2 sources, one of them weight >= AGENCY_WEIGHT and kind agency|official. */
  BREAKING_AGENCY_MIN_SOURCES: 2,
  BREAKING_AGENCY_WEIGHT: 0.85,
  BREAKING_MAX_AGE_H: 12,
  FEATURED_MAX: 6,
  FEATURED_MAX_PER_CATEGORY: 2,
  FEATURED_MAX_PER_LEAD_SOURCE: 2,
} as const;

/** Sensitive classes that are never flagged breaking (CONTENT-POLICY §6: push "Never"). */
export const NEVER_BREAKING = new Set([
  "graphic",
  "sexual",
  "minor",
  "self-harm",
  "obituary",
  "crime-private",
  "identity",
]);
/** Classes that need 2+ credible sources even through the agency fast path. */
const MULTI_SOURCE_ONLY = new Set(["security", "disaster", "health", "crime-public", "election"]);

export interface SourceReport {
  sourceId: string;
  weight: number;
  kind?: string;
  /** epoch ms of this source's FIRST article in the story */
  firstAt: number;
}

export interface HeatInput {
  reports: SourceReport[];
  lastAt: number;
  now: number;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function computeHeat({ reports, lastAt, now }: HeatInput): number {
  if (reports.length === 0) return 0;
  const P = RANK_PARAMS;
  const wsum = reports.reduce((s, r) => s + clamp(r.weight, 0.1, 1), 0);
  const velocity = reports.filter(
    (r) => now - r.firstAt <= P.VELOCITY_WINDOW_MIN * 60_000 && r.firstAt <= now,
  ).length;
  const raw = P.SOURCE_COEF * wsum ** P.SOURCE_EXP + P.VELOCITY_COEF * velocity;
  const ageH = Math.max(0, now - lastAt) / 3_600_000;
  const decay = 0.5 ** (ageH / P.HEAT_HALF_LIFE_H);
  return Math.round(clamp(100 * (1 - Math.exp(-(raw * decay) / P.HEAT_SCALE)), 0, 100) * 10) / 10;
}

/** Popularity from analytics counters (views + 2x shares), log-damped and decayed by story age. */
export function popularityScore(o: { views: number; shares: number; ageHours: number }): number {
  const base = Math.log1p(Math.max(0, o.views)) + 2 * Math.log1p(Math.max(0, o.shares));
  return (
    Math.round(base * 0.5 ** (Math.max(0, o.ageHours) / RANK_PARAMS.POPULARITY_HALF_LIFE_H) * 1000) / 1000
  );
}

export interface BreakingInput {
  reports: SourceReport[];
  sensitive: string | null;
  electionPolitical: boolean;
  electionMode: boolean;
  now: number;
}
export interface BreakingResult {
  breaking: boolean;
  /** epoch ms when the threshold was first met (end of the qualifying window) */
  at: number | null;
  reason: "multi-source" | "agency" | "blocked-sensitive" | "blocked-election" | "stale" | "thin";
}

/**
 * Breaking detection. Not breaking when: sensitive class in NEVER_BREAKING; election mode and the story is
 * political (unless >= 3 sources including an agency/official source, i.e. official results); window older than
 * BREAKING_MAX_AGE_H. Agency fast path: 2 sources incl. one strong agency/official (not for MULTI_SOURCE_ONLY classes).
 */
export function detectBreaking(i: BreakingInput): BreakingResult {
  const P = RANK_PARAMS;
  if (i.sensitive && NEVER_BREAKING.has(i.sensitive))
    return { breaking: false, at: null, reason: "blocked-sensitive" };
  const sorted = [...i.reports].sort((a, b) => a.firstAt - b.firstAt);
  const windowMs = P.BREAKING_WINDOW_MIN * 60_000;
  const strong = (r: SourceReport) =>
    (r.kind === "agency" || r.kind === "official") && r.weight >= P.BREAKING_AGENCY_WEIGHT;
  const stricter =
    (i.electionMode && i.electionPolitical) || (i.sensitive ? MULTI_SOURCE_ONLY.has(i.sensitive) : false);
  let hit: { at: number; reason: "multi-source" | "agency" } | null = null;
  for (let a = 0; a < sorted.length && !hit; a++) {
    const start = (sorted[a] as SourceReport).firstAt;
    const win = sorted.filter((r) => r.firstAt >= start && r.firstAt - start <= windowMs);
    const wsum = win.reduce((s, r) => s + r.weight, 0);
    const end = Math.max(...win.map((r) => r.firstAt));
    if (win.length >= P.BREAKING_MIN_SOURCES && wsum >= P.BREAKING_MIN_WEIGHT_SUM) {
      hit = { at: end, reason: "multi-source" };
    } else if (!stricter && win.length >= P.BREAKING_AGENCY_MIN_SOURCES && win.some(strong)) {
      hit = { at: end, reason: "agency" };
    }
  }
  if (!hit) return { breaking: false, at: null, reason: "thin" };
  if (i.electionMode && i.electionPolitical) {
    const official = sorted.some((r) => r.kind === "agency" || r.kind === "official");
    if (!(official && sorted.length >= 3)) return { breaking: false, at: null, reason: "blocked-election" };
  }
  if (i.now - hit.at > P.BREAKING_MAX_AGE_H * 3_600_000)
    return { breaking: false, at: hit.at, reason: "stale" };
  return { breaking: true, at: hit.at, reason: hit.reason };
}

export interface FeaturedCandidate {
  id: string;
  category: string;
  leadSourceId: string;
  heat: number;
  sourceCount: number;
  hasImage: boolean;
  sensitive: string | null;
  aiBlocked?: boolean;
  electionPolitical?: boolean;
  /** editor pin (admin) — pinned stories come first */
  pinned?: boolean;
  /** epoch ms of the last article */
  lastAt: number;
}

/** Quality in [0,1] used by the featured picker. */
export function featuredQuality(c: FeaturedCandidate, now: number): number {
  const fresh = 0.5 ** (Math.max(0, now - c.lastAt) / 3_600_000 / 12);
  const q =
    0.45 * (c.heat / 100) +
    0.2 * Math.min(1, (c.sourceCount - 1) / 4) +
    0.15 * (c.hasImage ? 1 : 0) +
    0.2 * fresh;
  return c.sensitive ? q * 0.4 : q;
}

/**
 * "Öne Çıkanlar": greedy pick by quality with diversity caps (per category, per lead source). Sensitive stories
 * of the never-breaking classes are excluded outright. Returns ids in display order.
 */
export function pickFeatured(
  cands: FeaturedCandidate[],
  now: number,
  o: { max?: number; perCategory?: number; perSource?: number } = {},
): string[] {
  const max = o.max ?? RANK_PARAMS.FEATURED_MAX;
  const perCat = o.perCategory ?? RANK_PARAMS.FEATURED_MAX_PER_CATEGORY;
  const perSrc = o.perSource ?? RANK_PARAMS.FEATURED_MAX_PER_LEAD_SOURCE;
  const pool = cands
    .filter((c) => !(c.sensitive && NEVER_BREAKING.has(c.sensitive)))
    .map((c) => ({ c, q: featuredQuality(c, now) + (c.pinned ? 10 : 0) }))
    .sort((a, b) => b.q - a.q || a.c.id.localeCompare(b.c.id));
  const out: string[] = [];
  const cat = new Map<string, number>();
  const src = new Map<string, number>();
  for (const { c } of pool) {
    if (out.length >= max) break;
    if ((cat.get(c.category) ?? 0) >= perCat && !c.pinned) continue;
    if ((src.get(c.leadSourceId) ?? 0) >= perSrc && !c.pinned) continue;
    out.push(c.id);
    cat.set(c.category, (cat.get(c.category) ?? 0) + 1);
    src.set(c.leadSourceId, (src.get(c.leadSourceId) ?? 0) + 1);
  }
  return out;
}
