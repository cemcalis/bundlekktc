import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { buildPagerList } from "./pager-math";
import { getReadingList } from "./reading-list";
import { StoryPager } from "./StoryPager";

export { openPath } from "./story-nav";

/**
 * Story route. The story you opened plus the list you came from (feed tab, topic, search) become a pager, so a
 * swipe or the arrows move to the neighbouring story. A deep link or push opens the story alone.
 */
export default function StoryScreen() {
  const { ref } = useLocalSearchParams<{ ref: string }>();
  const opened = String(ref ?? "");
  // The list is frozen at open time: the feed re-sorting behind the reader must not move the pages.
  const { refs, index } = useMemo(() => buildPagerList(getReadingList(), opened), [opened]);
  return <StoryPager key={opened} refs={refs} initialIndex={index} />;
}
