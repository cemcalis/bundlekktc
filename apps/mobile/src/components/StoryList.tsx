import { type StoryCard as StoryCardData, uniqueById } from "@ada/shared";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { createContext, type ReactElement, type ReactNode, type Ref, useCallback, useContext } from "react";
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  type ScrollViewProps,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedRef,
  useScrollOffset,
  useSharedValue,
} from "react-native-reanimated";
import type { LabelKind } from "@/features/feed/labels";
import { useI18n } from "@/i18n";
import { haptic } from "@/lib/haptics";
import { useFirstRenderOnly } from "@/lib/motion";
import { useLayoutClass, useTheme } from "@/theme";
import { AppText } from "./AppText";
import { useTabClearance } from "./chrome";
import { useGutter } from "./Layout";
import { PullIndicator } from "./PullIndicator";
import { StoryCard, type StoryCardVariant } from "./StoryCard";

export interface StoryListProps {
  stories: readonly StoryCardData[];
  /** Rendered above the first story (tabs, banners, widgets, highlights carousel). */
  header?: ReactElement | null;
  variantFor?: (story: StoryCardData, index: number) => StoryCardVariant;
  onPressStory?: (story: StoryCardData) => void;
  bookmarkedIds?: ReadonlySet<string>;
  onToggleBookmark?: (story: StoryCardData) => void;
  readIds?: ReadonlySet<string>;
  /** Honest per-card label (En çok okunan / Senin için / Öne çıkan); null/undefined = none. */
  labelFor?: (story: StoryCardData) => LabelKind | null;
  onEndReached?: () => void;
  loadingMore?: boolean;
  /** True when the server has no more pages: shows "Bugünlük bu kadar". */
  ended?: boolean;
  /** Replaces the plain "end of feed" line once the list is exhausted (caught-up state with next actions). */
  endFooter?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Shown instead of the list when `stories` is empty (EmptyState/ErrorState/SkeletonList). */
  empty?: ReactNode;
  /** Space for tab bar / mini player when the list scrolls under them. */
  bottomInset?: number;
  /** Imperative list handle (scroll to top / restore offset). Added by mobile-screens. */
  listRef?: Ref<FlashListRef<StoryCardData>>;
  /** Scroll offset in points (throttled by the platform) for the new-stories pill and scroll memory. */
  onScrollOffset?: (y: number) => void;
  /**
   * Receives the scroll offset on the UI thread (Reanimated `useScrollOffset` on the underlying scroll
   * view, no JS round trip). Drives glass headers, parallax and the custom pull indicator.
   */
  scrollY?: SharedValue<number>;
}

const ScrollRefCtx = createContext<((inst: unknown) => void) | null>(null);

/** FlashList's scroll component: a Reanimated ScrollView whose animated ref feeds `useScrollOffset`. */
function UiThreadScroll(props: ScrollViewProps & { ref?: Ref<unknown> }) {
  const setAnimatedRef = useContext(ScrollRefCtx);
  const { ref, ...rest } = props;
  return (
    <Animated.ScrollView
      {...rest}
      ref={(inst) => {
        setAnimatedRef?.(inst);
        if (typeof ref === "function") ref(inst as never);
        else if (ref) (ref as { current: unknown }).current = inst;
      }}
    />
  );
}

const defaultVariant = (s: StoryCardData, i: number): StoryCardVariant =>
  s.flags.breaking ? "breaking" : i === 0 ? "hero" : "standard";

/**
 * Feed list on FlashList: memoised cells, adaptive columns (1 on phones, 2 from 768 pt; hero cards
 * span the full width), pull-to-refresh with haptic, end-of-feed marker. Screens only supply data.
 */
export function StoryList({
  stories,
  header,
  variantFor = defaultVariant,
  onPressStory,
  bookmarkedIds,
  onToggleBookmark,
  readIds,
  labelFor,
  onEndReached,
  loadingMore,
  ended,
  endFooter,
  refreshing,
  onRefresh,
  empty,
  bottomInset = 24,
  listRef,
  onScrollOffset,
  scrollY,
}: StoryListProps) {
  const { isTablet } = useLayoutClass();
  const { t } = useI18n();
  const gutter = useGutter();
  const clearance = useTabClearance();
  const { colors } = useTheme();
  const own = useSharedValue(0);
  const offset = scrollY ?? own;
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  useScrollOffset(scrollRef, offset);
  const cols = isTablet ? 2 : 1;
  const half = cols > 1 ? 8 : 0;

  const renderItem = useCallback(
    ({ item, index }: { item: StoryCardData; index: number }) => (
      <Staged index={index} style={{ paddingHorizontal: half, paddingBottom: 16 }}>
        <StoryCard
          story={item}
          variant={variantFor(item, index)}
          onPress={onPressStory}
          bookmarked={bookmarkedIds?.has(item.shortId)}
          onToggleBookmark={onToggleBookmark}
          read={readIds?.has(item.shortId)}
          badge={labelFor?.(item) ?? null}
        />
      </Staged>
    ),
    [variantFor, onPressStory, bookmarkedIds, onToggleBookmark, readIds, labelFor, half],
  );

  if (stories.length === 0 && empty) {
    return (
      <View style={styles.flex}>
        {header}
        {empty}
      </View>
    );
  }
  return (
    <ScrollRefCtx.Provider value={scrollRef as unknown as (inst: unknown) => void}>
      <FlashList
        ref={listRef}
        renderScrollComponent={UiThreadScroll}
        key={`cols-${cols}`}
        onScroll={onScrollOffset ? (e) => onScrollOffset(e.nativeEvent.contentOffset.y) : undefined}
        scrollEventThrottle={64}
        data={uniqueById(stories as StoryCardData[])}
        numColumns={cols}
        keyExtractor={(s) => s.id}
        renderItem={renderItem}
        getItemType={(s, i) => variantFor(s, i)}
        overrideItemLayout={(layout, s, i) => {
          if (cols > 1 && variantFor(s, i) === "hero") layout.span = cols;
        }}
        ListHeaderComponent={header ?? undefined}
        ListFooterComponent={
          <Footer loading={loadingMore} ended={ended} label={t("a.state.endOfFeed")} custom={endFooter} />
        }
        onEndReached={onEndReached}
        onEndReachedThreshold={1.2}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={!!refreshing}
              tintColor={scrollY && Platform.OS === "ios" ? "transparent" : colors.brand}
              colors={[colors.brand]}
              progressBackgroundColor={colors.surfaceRaised}
              onRefresh={() => {
                haptic("pullRefresh");
                onRefresh();
              }}
            />
          ) : undefined
        }
        contentContainerStyle={{ paddingHorizontal: gutter - half, paddingBottom: bottomInset + clearance }}
        showsVerticalScrollIndicator={false}
      />
      {scrollY && onRefresh ? <PullIndicator scrollY={scrollY} refreshing={refreshing} /> : null}
    </ScrollRefCtx.Provider>
  );
}

/** First-render entrance for the first few cards only (never in recycled cells: see useFirstRenderOnly). */
function Staged({ index, style, children }: { index: number; style: ViewStyle; children: ReactNode }) {
  const entering = useFirstRenderOnly("story-list", index);
  return (
    <Animated.View entering={entering} style={style}>
      {children}
    </Animated.View>
  );
}

function Footer({
  loading,
  ended,
  label,
  custom,
}: {
  loading?: boolean;
  ended?: boolean;
  label: string;
  custom?: ReactNode;
}) {
  const { colors } = useTheme();
  if (loading) return <ActivityIndicator style={styles.footer} color={colors.brand} />;
  if (!ended) return null;
  if (custom) return <>{custom}</>;
  return (
    <View style={styles.footer}>
      <AppText variant="bodySm" color="text3" style={styles.center}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  footer: { paddingVertical: 24, alignItems: "center" },
  center: { textAlign: "center" },
});
