/** Pure helpers for the offline store (unit-tested). */
export interface StoredMeta {
  shortId: string;
  bytes: number;
  savedAt: string;
}

export const LIMITS_MB = [50, 100, 250, 500] as const;
export const DEFAULT_LIMIT_MB = 100;

export function formatBytes(n: number, locale = "tr"): string {
  const fmt = (v: number, unit: string) =>
    `${new Intl.NumberFormat(locale, { maximumFractionDigits: v < 10 ? 1 : 0 }).format(v)} ${unit}`;
  if (n < 1024) return fmt(n, "B");
  if (n < 1024 * 1024) return fmt(n / 1024, "KB");
  return fmt(n / 1024 / 1024, "MB");
}

/** Oldest-first ids to delete so the total fits `limitBytes` (the newest items are kept). */
export function planTrim(items: readonly StoredMeta[], limitBytes: number): string[] {
  let total = items.reduce((n, i) => n + i.bytes, 0);
  if (total <= limitBytes) return [];
  const oldestFirst = [...items].sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  const out: string[] = [];
  for (const it of oldestFirst) {
    if (total <= limitBytes) break;
    out.push(it.shortId);
    total -= it.bytes;
  }
  return out;
}

export const utf8Bytes = (s: string) => {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c >= 0xd800 && c <= 0xdbff ? 4 : 3;
    if (c >= 0xd800 && c <= 0xdbff) i++;
  }
  return n;
};

/** Stories of a package: matches by source, topic, district or category; newest first, de-duplicated. */
export function pickPackageStories<
  S extends {
    shortId: string;
    updatedAt: string;
    sources: { id: string }[];
    category: string;
    topics: { slug: string }[];
    districts: string[];
  },
>(
  pool: readonly S[],
  pkg: {
    sourceIds: readonly string[];
    topicSlugs: readonly string[];
    districtIds: readonly string[];
    categories: readonly string[];
  },
  max: number,
): S[] {
  const seen = new Set<string>();
  const hit = (s: S) =>
    s.sources.some((x) => pkg.sourceIds.includes(x.id)) ||
    s.topics.some((x) => pkg.topicSlugs.includes(x.slug)) ||
    s.districts.some((d) => pkg.districtIds.includes(d)) ||
    pkg.categories.includes(s.category);
  return [...pool]
    .filter(hit)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter((s) => {
      if (seen.has(s.shortId)) return false;
      seen.add(s.shortId);
      return true;
    })
    .slice(0, max);
}
