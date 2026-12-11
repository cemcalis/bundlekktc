/**
 * "The list you came from" for the web reader (pure, tested). Any list page records the story links it shows
 * (in page order) when a story link is clicked; the story page reads them to offer previous / next story.
 * Stored in sessionStorage only: it lives as long as the tab and never leaves the browser.
 */
export interface ReadItem {
  path: string;
  title: string;
}
export const READ_LIST_KEY = "ada.readlist";
export const READ_DIR_KEY = "ada.readdir";
const MAX_ITEMS = 60;
const MAX_AGE_MS = 6 * 3_600_000;

const STORY_RE = /^(?:\/[a-z]{2})?\/haber\/([^/?#]+)\/?$/;
export const isStoryPath = (pathname: string): boolean => STORY_RE.test(pathname);
/** `slug-id` of a story path (locale prefix and trailing slash ignored): the identity used to compare entries. */
export const storyKey = (pathname: string): string | null => STORY_RE.exec(pathname)?.[1] ?? null;

/** Story links in page order, de-duplicated (a card may link twice: image and title). */
export function collectList(links: readonly { path: string; title: string }[]): ReadItem[] {
  const seen = new Set<string>();
  const out: ReadItem[] = [];
  for (const l of links) {
    const key = storyKey(l.path);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    // Locale-free path: the locale-aware router adds the prefix again.
    out.push({ path: `/haber/${key}`, title: l.title.replace(/\s+/g, " ").trim() });
  }
  return out;
}

/** Same list, trimmed to a window around the story that was clicked so a long feed stays small. */
export function windowAround(list: readonly ReadItem[], path: string, size = MAX_ITEMS): ReadItem[] {
  const at = list.findIndex((x) => storyKey(x.path) === storyKey(path));
  if (at < 0 || list.length <= size) return [...list];
  const start = Math.min(Math.max(0, at - Math.floor(size / 4)), list.length - size);
  return list.slice(start, start + size);
}

export const indexIn = (list: readonly ReadItem[], path: string): number => {
  const key = storyKey(path);
  return key ? list.findIndex((x) => storyKey(x.path) === key) : -1;
};

export function neighbours(list: readonly ReadItem[], index: number) {
  return { prev: index > 0 ? (list[index - 1] ?? null) : null, next: list[index + 1] ?? null };
}

export function serialize(list: readonly ReadItem[], now: number): string {
  return JSON.stringify({ at: now, items: list });
}

/** Defensive parse: bad JSON, wrong shape, foreign paths and stale lists all give an empty list. */
export function parse(raw: string | null, now: number): ReadItem[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as { at?: unknown; items?: unknown };
    if (typeof v.at !== "number" || now - v.at > MAX_AGE_MS || !Array.isArray(v.items)) return [];
    return collectList(
      v.items.filter(
        (x): x is ReadItem =>
          typeof x === "object" &&
          x !== null &&
          typeof (x as ReadItem).path === "string" &&
          typeof (x as ReadItem).title === "string",
      ),
    );
  } catch {
    return [];
  }
}

/** Arrow keys: left = previous in left-to-right pages, mirrored in right-to-left ones. */
export function arrowDir(key: string, rtl: boolean): "prev" | "next" | null {
  if (key !== "ArrowLeft" && key !== "ArrowRight") return null;
  const left = key === "ArrowLeft";
  return left !== rtl ? "prev" : "next";
}

/**
 * Horizontal swipe: finger moves right = previous (left-to-right pages). Needs a clear horizontal gesture
 * (>= 72 px, at least twice the vertical travel) and must not start inside something that scrolls sideways itself.
 */
export function swipeDir(
  dx: number,
  dy: number,
  rtl: boolean,
  startedInScroller: boolean,
): "prev" | "next" | null {
  if (startedInScroller) return null;
  if (Math.abs(dx) < 72 || Math.abs(dx) < 2 * Math.abs(dy)) return null;
  const right = dx > 0;
  return right !== rtl ? "prev" : "next";
}

export function positionText(index: number, total: number): string | null {
  return total > 1 && index >= 0 ? `${index + 1} / ${total}` : null;
}
