import type { StoryCard as StoryCardData } from "@ada/shared";
import { useRef, useState } from "react";
import { FlatList, StyleSheet, useWindowDimensions, View } from "react-native";
import { SectionHeader, StoryCard, useGutter } from "@/components";
import { useT } from "@/features/strings";
import { useLayoutClass, useTheme } from "@/theme";

/** 'Öne Çıkanlar' carousel: snap paging, max 6 heroes, dots, no autoplay (DESIGN 9). */
export function Highlights({
  stories,
  onPress,
  bookmarked,
  onToggleBookmark,
}: {
  stories: readonly StoryCardData[];
  onPress: (s: StoryCardData) => void;
  bookmarked: ReadonlySet<string>;
  onToggleBookmark: (s: StoryCardData) => void;
}) {
  const t = useT();
  const { colors, reducedMotion } = useTheme();
  const gutter = useGutter();
  const { width } = useWindowDimensions();
  const { isTablet } = useLayoutClass();
  const [page, setPage] = useState(0);
  const list = useRef<FlatList>(null);
  const items = stories.slice(0, 6);
  if (items.length === 0) return null;
  const gap = 12;
  const cardW = Math.min(isTablet ? 520 : width - gutter * 2, 560);
  const step = cardW + gap;
  return (
    <View style={styles.wrap}>
      <SectionHeader title={t("feed.highlights")} />
      <View style={{ marginHorizontal: -gutter }}>
        <FlatList
          ref={list}
          horizontal
          data={items}
          keyExtractor={(s) => s.id}
          showsHorizontalScrollIndicator={false}
          snapToInterval={step}
          decelerationRate={reducedMotion ? "normal" : "fast"}
          contentContainerStyle={{ paddingHorizontal: gutter, gap }}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / step))}
          accessibilityLabel={t("feed.highlights")}
          renderItem={({ item, index }) => (
            <View
              style={{ width: cardW }}
              accessibilityLabel={t("feed.highlightsPage", { index: index + 1, total: items.length })}
            >
              <StoryCard
                story={item}
                variant="hero"
                onPress={onPress}
                bookmarked={bookmarked.has(item.shortId)}
                onToggleBookmark={onToggleBookmark}
              />
            </View>
          )}
        />
      </View>
      {items.length > 1 ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {items.map((s, i) => (
            <View
              key={s.id}
              style={{
                width: i === page ? 18 : 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: i === page ? colors.brand : colors.borderStrong,
                opacity: i === page ? 1 : 0.5,
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  dots: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 5, paddingTop: 10 },
});
