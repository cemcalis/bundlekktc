/**
 * Retention maths (pure, unit-tested): gentle daily brief progress and the "continue" list.
 * No streaks, no guilt: only "N stories left" and a calm "all done".
 */
export interface SeenEntry {
  shortId: string;
  /** ISO time the story was opened. */
  at: string;
}

/** YYYY-MM-DD in the KKTC time zone (the user's "today"). */
export function localDay(date: Date | string, timeZone = "Europe/Nicosia"): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export const DAILY_TARGET = 5;

/** The daily brief: first `target` distinct stories across the given lists (highlights first). */
export function dailyBrief<T extends { shortId: string }>(lists: T[][], target = DAILY_TARGET): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of lists)
    for (const s of list) {
      if (seen.has(s.shortId)) continue;
      seen.add(s.shortId);
      out.push(s);
      if (out.length >= target) return out;
    }
  return out;
}

export interface BriefProgress {
  total: number;
  done: number;
  remaining: number;
  /** 0..1 */
  ratio: number;
  /** First brief story not opened today (what the card opens). */
  nextId: string | null;
}

export function briefProgress(
  brief: { shortId: string }[],
  history: SeenEntry[],
  now = new Date(),
): BriefProgress {
  const today = localDay(now);
  const openedToday = new Set(history.filter((h) => localDay(h.at) === today).map((h) => h.shortId));
  const done = brief.filter((s) => openedToday.has(s.shortId)).length;
  const next = brief.find((s) => !openedToday.has(s.shortId));
  return {
    total: brief.length,
    done,
    remaining: brief.length - done,
    ratio: brief.length === 0 ? 0 : done / brief.length,
    nextId: next?.shortId ?? null,
  };
}

/** "Continue" shelf: stories opened in the last `hours`, newest first, one per story, capped. */
export function continueList<T extends { shortId: string; at: string; subject?: string }>(
  history: T[],
  now = new Date(),
  hours = 72,
  max = 3,
): T[] {
  const cutoff = now.getTime() - hours * 3_600_000;
  const seen = new Set<string>();
  const out: T[] = [];
  const recent = history
    .filter((h) => (h.subject ?? "story") === "story" && new Date(h.at).getTime() >= cutoff)
    .sort((a, b) => b.at.localeCompare(a.at));
  for (const h of recent) {
    if (seen.has(h.shortId)) continue;
    seen.add(h.shortId);
    out.push(h);
    if (out.length >= max) break;
  }
  return out;
}

/** "For you" shelf: personal stories that are not already visible elsewhere on the home screen. */
export function forYouPicks<T extends { shortId: string }>(
  personal: T[],
  visible: { shortId: string }[],
  max = 3,
): T[] {
  const hide = new Set(visible.map((v) => v.shortId));
  return personal.filter((s) => !hide.has(s.shortId)).slice(0, max);
}

/** One remembered read on this browser (no personal data: path + the page title the user saw). */
export interface ReadEntry {
  path: string;
  title: string;
  at: string;
}
export const READ_LOG_KEY = "ada-reading";
export const READ_LOG_CAP = 30;

/** Story and article pages end in `-<8 char id>` (see docs/SEO.md); hubs, search and Rehber do not count as reads. */
export function isReadablePath(pathname: string): boolean {
  const p = pathname.replace(/^\/(en|de|ru|ar|fa|el|fr)(?=\/)/, "");
  return (
    /^\/(haber|[a-z-]+)\/[a-z0-9-]+-[a-z0-9]{8}\/?$/.test(p) &&
    !/^\/(arsiv|konu|ilce|kaynak|yazar|rehber|oyunlar|ozet|kisa)\//.test(p)
  );
}

/** Add a read to the log: newest first, one per path, capped. Pure. */
export function addRead(log: ReadEntry[], e: ReadEntry, cap = READ_LOG_CAP): ReadEntry[] {
  return [e, ...log.filter((x) => x.path !== e.path)].slice(0, cap);
}

/** Page titles look like "Headline | Brand": keep the headline. */
export function cleanTitle(title: string, brand: string): string {
  const t = title.trim();
  const suffix = ` | ${brand}`;
  return t.endsWith(suffix) ? t.slice(0, -suffix.length) : t;
}
