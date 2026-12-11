/**
 * "The list you came from": the feed (or topic list) records the refs it shows right before opening a story,
 * the pager reads them. Module memory only: a cold start into a story (deep link, push) has no list and the
 * story opens alone, which is correct.
 */
let current: string[] = [];
let version = 0;

export const setReadingList = (refs: readonly string[]): void => {
  current = [...refs];
  version += 1;
};
export const getReadingList = (): readonly string[] => current;
export const readingListVersion = (): number => version;
export const clearReadingList = (): void => {
  current = [];
  version += 1;
};
