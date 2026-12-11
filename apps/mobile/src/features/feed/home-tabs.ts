/**
 * Home top tabs (pure, tested): Öne çıkanlar, Tümü, Sana özel, then the topics the reader follows, then the
 * categories. The last chosen tab is remembered and restored only if it still exists.
 */
export const TAB_HOME = "home";
export const TAB_ALL = "all";
export const TAB_FOR_YOU = "foryou";
export const TAB_MY_ADA = "myada";
export const TOPIC_PREFIX = "topic:";
export const LAST_TAB_KEY = "ada.feed.lastTab";
const MAX_TOPIC_TABS = 6;

export interface TabItem {
  key: string;
  label: string;
}
export interface TopicRef {
  slug: string;
  name: string;
}

export const topicKey = (slug: string) => `${TOPIC_PREFIX}${slug}`;
export const isTopicKey = (key: string) => key.startsWith(TOPIC_PREFIX);
export const topicSlug = (key: string) => key.slice(TOPIC_PREFIX.length);

export function buildHomeTabs(o: {
  labels: { home: string; all: string; foryou: string };
  followedTopics: readonly TopicRef[];
  categories: readonly TabItem[];
}): TabItem[] {
  const topics = o.followedTopics.slice(0, MAX_TOPIC_TABS);
  const topicSlugs = new Set(topics.map((t) => t.slug));
  return [
    { key: TAB_HOME, label: o.labels.home },
    { key: TAB_ALL, label: o.labels.all },
    { key: TAB_FOR_YOU, label: o.labels.foryou },
    ...topics.map((t) => ({ key: topicKey(t.slug), label: t.name })),
    // a category and a followed topic with the same slug would be two tabs for one list
    ...o.categories.filter((c) => !topicSlugs.has(c.key)),
  ];
}

/** Saved tab if it is still offered, else the first tab. `myada` is a valid target even though it has no tab. */
export function resolveTab(saved: unknown, tabs: readonly TabItem[]): string {
  if (typeof saved !== "string") return TAB_HOME;
  if (saved === TAB_MY_ADA) return saved;
  return tabs.some((t) => t.key === saved) ? saved : TAB_HOME;
}

/** Tabs whose list is the plain newest-first feed (no shelves above it). */
export const isListOnlyTab = (key: string) => key === TAB_ALL;
