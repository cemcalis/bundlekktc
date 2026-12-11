/**
 * Displayed story headline.
 *
 * `stories.original_title` is the lead article's title, picked when the cluster was first built. For a story that
 * keeps growing (a draw "tonight", then "the draw took place") it goes stale while the summary moves on, and for a
 * Turkish page it can be an English wire headline. When there is no gate-passed AI headline we therefore derive the
 * headline from the freshest, best-written member title in the reader's language; the lead title stays the default.
 * Pure function, no I/O.
 */
export interface HeadlineMember {
  title: string;
  lang: string;
  published_at: string;
  weight: number;
}

/** How long after the lead the story may keep going before the lead title is considered stale. */
export const STALE_AFTER_MS = 3 * 3_600_000;
/** Titles published within this window of the newest member count as "the freshest". */
export const FRESH_WINDOW_MS = 6 * 3_600_000;

/** 0..1, how presentable a title is as a card headline (clickbait, site suffixes, shouting, cut-offs score low). */
export function titleQuality(raw: string): number {
  const t = raw.trim();
  if (t.length < 20 || t.length > 150) return 0;
  let q = 1;
  if (/\s[|–—-]\s+[^|–—-]{2,40}$/u.test(t) && /\|/.test(t)) q -= 0.5; // "Başlık | Site Adı"
  if (/canlı\s+[iİ]zle|canlı\s+yayın|[iİ]zle\s*$|\b[iİ]zle\b.*\|/iu.test(t)) q -= 0.6;
  if (/^(?:son dakika|flaş|video|foto|galeri)[\s.:!…-]/iu.test(t)) q -= 0.3;
  if (/(?:…|\.\.\.)$/u.test(t)) q -= 0.5;
  const letters = t.replace(/[^\p{L}]/gu, "");
  const upper = letters.replace(/[^\p{Lu}]/gu, "");
  if (letters.length > 12 && upper.length / letters.length > 0.6) q -= 0.5; // ALL CAPS
  if (/[!?]{2,}/.test(t)) q -= 0.3;
  if (/https?:\/\//.test(t)) q -= 0.8;
  return Math.max(0, q);
}

export interface PickInput {
  leadTitle: string;
  leadLang: string | null;
  leadPublishedAt: string | null;
  lastPublishedAt: string;
  locale: string;
  members: HeadlineMember[];
}

/** The title to show, and whether it differs from the lead's. */
export function pickDisplayTitle(i: PickInput): string {
  const want = i.locale === "tr" ? "tr" : i.locale === "en" ? "en" : null;
  const leadQ = titleQuality(i.leadTitle);
  const leadAt = i.leadPublishedAt ? Date.parse(i.leadPublishedAt) : Number.NaN;
  const lastAt = Date.parse(i.lastPublishedAt);
  const stale = Number.isFinite(leadAt) && Number.isFinite(lastAt) && lastAt - leadAt >= STALE_AFTER_MS;
  const wrongLang = want !== null && i.leadLang !== null && i.leadLang !== want;
  if (!stale && !wrongLang && leadQ >= 0.5) return i.leadTitle;

  let pool = i.members.filter((m) => titleQuality(m.title) >= 0.5);
  if (want) {
    const same = pool.filter((m) => m.lang === want);
    if (same.length > 0) pool = same;
    else if (wrongLang) return i.leadTitle; // nothing in the reader's language: keep the original
  }
  if (pool.length === 0) return i.leadTitle;
  let newest = 0;
  for (const m of pool) newest = Math.max(newest, Date.parse(m.published_at) || 0);
  const fresh = stale
    ? pool.filter((m) => newest - (Date.parse(m.published_at) || 0) <= FRESH_WINDOW_MS)
    : pool;
  const ranked = (fresh.length > 0 ? fresh : pool).sort(
    (a, b) =>
      titleQuality(b.title) - titleQuality(a.title) ||
      b.weight - a.weight ||
      Date.parse(b.published_at) - Date.parse(a.published_at) ||
      a.title.localeCompare(b.title),
  );
  const best = ranked[0];
  if (!best) return i.leadTitle;
  // keep a well-written lead when the freshest alternative is no better and the language is right
  if (!wrongLang && leadQ >= titleQuality(best.title) && !stale) return i.leadTitle;
  return best.title.trim();
}
