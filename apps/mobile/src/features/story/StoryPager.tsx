import { useCallback, useMemo, useRef, useState } from "react";
import { FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { track } from "@/data";
import { StoryGrowthHint } from "@/features/growth/StoryGrowthHint";
import { useLayoutClass, useTheme } from "@/theme";
import { inWindow, stepIndex } from "./pager-math";
import { StoryChrome } from "./StoryChrome";
import { StoryPageBody } from "./StoryPageBody";

/**
 * Story pager: swipe sideways between the stories of the list the reader came from. Only the visible page and one
 * neighbour per side are mounted (the neighbours are the preload), each page scrolls on its own, and the chrome
 * (header, action bar, sheets) is shared so it stays put. Transform-only paging is done by the native scroller.
 */
export function StoryPager({ refs, initialIndex }: { refs: readonly string[]; initialIndex: number }) {
  const { width } = useWindowDimensions();
  const { colors, reducedMotion, isSenior } = useTheme();
  const { isTablet } = useLayoutClass();
  const insets = useSafeAreaInsets();
  const heroH = (isTablet ? 320 : 236) + insets.top;
  const [index, setIndex] = useState(initialIndex);
  const [reportOpen, setReportOpen] = useState(false);
  const activeIndex = useSharedValue(initialIndex);
  const activeY = useSharedValue(0);
  const listRef = useRef<FlatList<string>>(null);
  const total = refs.length;

  const shown = useRef(initialIndex);
  const settle = useCallback(
    (i: number) => {
      if (i === shown.current) return;
      shown.current = i;
      activeIndex.value = i;
      activeY.value = 0;
      setIndex(i);
      track("story_open", { via: "pager" });
    },
    [activeIndex, activeY],
  );
  // FlatList forbids swapping this callback after mount: a stable wrapper calls the latest settle.
  const settleRef = useRef(settle);
  settleRef.current = settle;
  const onViewable = useCallback(
    ({ viewableItems }: { viewableItems: { index?: number | null; isViewable: boolean }[] }) => {
      const first = viewableItems.find((v) => v.isViewable && typeof v.index === "number");
      if (first && typeof first.index === "number") settleRef.current(first.index);
    },
    [],
  );

  const go = useCallback(
    (dir: 1 | -1) => {
      const to = stepIndex(index, dir, total);
      if (to === null) return;
      listRef.current?.scrollToIndex({ index: to, animated: !reducedMotion });
      settle(to);
    },
    [index, total, reducedMotion, settle],
  );
  const onPrev = index > 0 ? () => go(-1) : null;
  const onNext = index < total - 1 ? () => go(1) : null;

  const viewability = useMemo(() => ({ itemVisiblePercentThreshold: 60 }), []);
  const renderItem = useCallback(
    ({ item, index: i }: { item: string; index: number }) => (
      <View
        style={{ width, backgroundColor: colors.bg }}
        // Preloaded neighbours are off screen: screen readers must only see the visible story.
        accessibilityElementsHidden={i !== index}
        importantForAccessibility={i === index ? "auto" : "no-hide-descendants"}
      >
        {inWindow(i, index) ? (
          <StoryPageBody
            storyRef={item}
            index={i}
            active={i === index}
            activeIndex={activeIndex}
            activeY={activeY}
            morphOrigin={i === initialIndex}
            heroH={heroH}
            onReport={() => setReportOpen(true)}
          />
        ) : null}
      </View>
    ),
    [width, colors.bg, index, activeIndex, activeY, initialIndex, heroH],
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <FlatList
        ref={listRef}
        data={refs as string[]}
        keyExtractor={(r) => r}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        // Kolay mod has no sideways swiping: previous/next stay as buttons.
        scrollEnabled={total > 1 && !isSenior}
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={initialIndex}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        windowSize={3}
        initialNumToRender={Math.min(total, 3)}
        maxToRenderPerBatch={2}
        onViewableItemsChanged={onViewable}
        viewabilityConfig={viewability}
        extraData={index}
        bounces={false}
        overScrollMode="never"
      />
      <StoryGrowthHint storyRef={refs[index] ?? refs[0] ?? ""} activeY={activeY} />
      <StoryChrome
        storyRef={refs[index] ?? refs[0] ?? ""}
        index={index}
        total={total}
        scrollY={activeY}
        heroH={heroH}
        onPrev={onPrev}
        onNext={onNext}
        reportOpen={reportOpen}
        setReportOpen={setReportOpen}
      />
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
