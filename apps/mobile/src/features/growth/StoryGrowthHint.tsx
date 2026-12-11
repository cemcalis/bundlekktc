import { useEffect } from "react";
import { useWindowDimensions } from "react-native";
import { runOnJS, type SharedValue, useAnimatedReaction } from "react-native-reanimated";
import { useStory } from "@/data";
import { noteRead, setStoryContext } from "./store";

/**
 * Renders nothing. Tells the growth host which story is open, whether it has a live timeline (then the "follow in a
 * widget" invitation fits) and whether the reader scrolled past the first screen (never invite before that).
 * A story counts as read after eight quiet seconds on it.
 */
export function StoryGrowthHint({ storyRef, activeY }: { storyRef: string; activeY: SharedValue<number> }) {
  const { height } = useWindowDimensions();
  const timeline = useStory(storyRef).data?.timeline.length ?? 0;
  useEffect(() => {
    setStoryContext({ storyRef, hasTimeline: timeline >= 2, pastFirstScreen: false });
    const t = setTimeout(() => void noteRead(), 8000);
    return () => {
      clearTimeout(t);
      setStoryContext({ storyRef: null, hasTimeline: false, pastFirstScreen: false });
    };
  }, [storyRef, timeline]);
  useAnimatedReaction(
    () => activeY.value > height * 0.9,
    (past, prev) => {
      if (past !== prev) runOnJS(setStoryContext)({ pastFirstScreen: past });
    },
  );
  return null;
}
