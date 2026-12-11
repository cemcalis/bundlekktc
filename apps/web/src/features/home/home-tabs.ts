/**
 * Home view tabs (pure, tested): Öne çıkanlar (the server-rendered editorial home), Tümü (everything, newest first),
 * Sana özel, the topics the reader follows, and Benim Ada'm. The last chosen tab is remembered (localStorage) and
 * restored only when it still exists.
 */
export const TAB_FEATURED = "akis";
export const TAB_ALL = "tumu";
export const TAB_FOR_YOU = "sana-ozel";
export const TAB_MINE = "benim-adam";
export const TOPIC_PREFIX = "topic:";
export const LAST_TAB_KEY = "ada.home.tab";
export const MAX_TOPIC_TABS = 6;

export interface TopicTab {
  value: string;
  label?: string;
  topic?: { slug: string; name: string };
}

export const topicValue = (slug: string) => `${TOPIC_PREFIX}${slug}`;
export const isTopicValue = (v: string) => v.startsWith(TOPIC_PREFIX);
export const topicSlugOf = (v: string) => v.slice(TOPIC_PREFIX.length);

/** Featured, All, then one tab per followed topic (de-duplicated, capped). Fixed tabs carry no label here. */
export function buildTopicTabs(followed: readonly { slug: string; name: string }[]): TopicTab[] {
  const seen = new Set<string>();
  const topics: TopicTab[] = [];
  for (const t of followed) {
    if (seen.has(t.slug) || topics.length >= MAX_TOPIC_TABS) continue;
    seen.add(t.slug);
    topics.push({ value: topicValue(t.slug), label: t.name, topic: t });
  }
  return [{ value: TAB_FEATURED }, { value: TAB_ALL }, ...topics];
}

const FIXED = new Set([TAB_FEATURED, TAB_ALL, TAB_FOR_YOU, TAB_MINE]);
export function resolveHomeTab(saved: unknown, topicTabs: readonly TopicTab[]): string {
  if (typeof saved !== "string") return TAB_FEATURED;
  if (FIXED.has(saved)) return saved;
  return topicTabs.some((t) => t.value === saved) ? saved : TAB_FEATURED;
}
