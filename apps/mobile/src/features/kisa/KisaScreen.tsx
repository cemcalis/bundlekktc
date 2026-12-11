import type { StoryCard } from "@ada/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Image as ExpoImage } from "expo-image";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  EmptyState,
  ErrorState,
  GlassScene,
  GlassSurface,
  Icon,
  PressableScale,
  resolveImageUrl,
  SkeletonList,
  useTabClearance,
} from "@/components";
import { api, track, useDeviceState, useFollows, usePrefs, useStoryList } from "@/data";
import { usePT } from "@/features/catalog/strings";
import { useBookmarks } from "@/features/common/bookmark";
import { useNav } from "@/features/common/nav";
import { ShareSheet } from "@/features/share/ShareSheet";
import { qk } from "@/lib/cache-keys";
import { haptic } from "@/lib/haptics";
import { springs } from "@/lib/motion";
import { useTheme } from "@/theme";
import { KisaCard } from "./KisaCard";
import { resolveSwipe, stepIndex } from "./summary";

/** Personal stories when the device follows something, else the latest. */
function useKisaStories() {
  const { prefs } = usePrefs();
  const { hasDevice } = useDeviceState();
  const follows = useFollows().data;
  const personal = hasDevice && (follows?.length ?? 0) > 0;
  const scope = { region: prefs.region, district: prefs.district ?? undefined };
  const forYou = useStoryList({ kind: "forYou" }, scope, { enabled: personal });
  const latest = useStoryList({ kind: "latest" }, scope, { enabled: !personal || forYou.isError });
  return personal && !forYou.isError ? forYou : latest;
}

/**
 * Kısa: one story per screen, swipe up for the next. Pan gesture on the UI thread (reanimated),
 * haptic on each snap, the next two stories (summary + photo) preloaded, buttons + a11y actions as the
 * non-gesture path, and a fade instead of the slide when reduced motion is on.
 */
export default function KisaScreen() {
  const t = usePT();
  const nav = useNav();
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  // the card (with its action row) must end above the floating glass tab bar / mini player
  const clearance = useTabClearance();
  const { colors, reducedMotion, motion } = useTheme();
  const { fontScale } = useWindowDimensions();
  const list = useKisaStories();
  const bookmarks = useBookmarks();
  const stories = list.data?.stories ?? [];
  const [index, setIndex] = useState(0);
  const [share, setShare] = useState<StoryCard | null>(null);
  const [h, setH] = useState(0);
  const y = useSharedValue(0);
  const H = useSharedValue(0);
  const total = stories.length;
  const at = Math.min(index, Math.max(0, total - 1));

  // Preload the next two stories: summary detail + image + the next page near the end.
  useEffect(() => {
    for (const s of stories.slice(at + 1, at + 3)) {
      void qc.prefetchQuery({
        queryKey: qk.story(s.shortId),
        queryFn: ({ signal }) => api.story(s.shortId, { signal }),
      });
      if (s.image?.src) void ExpoImage.prefetch(resolveImageUrl(s.image.src));
    }
    if (total - at <= 4 && list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
  }, [at, stories, total, qc, list]);

  useEffect(() => {
    const s = stories[at];
    if (s) track("story_open", { surface: "kisa", shortId: s.shortId });
  }, [at, stories]);

  const settle = useCallback(
    (dir: -1 | 1) => {
      const next = stepIndex(at, dir, total);
      if (next !== at) {
        haptic("swipeCommit");
        setIndex(next);
        AccessibilityInfo.announceForAccessibility(t("p.kisa.position", { current: next + 1, total }));
      }
      y.value = 0;
    },
    [at, total, y, t],
  );

  const go = useCallback(
    (dir: -1 | 1) => {
      if (stepIndex(at, dir, total) === at || h === 0) return;
      if (reducedMotion) {
        settle(dir);
        return;
      }
      y.value = withTiming(-dir * H.value, { duration: motion.duration.base }, (done) => {
        if (done) runOnJS(settle)(dir);
      });
    },
    [at, total, h, reducedMotion, y, H, settle, motion],
  );

  const pan = usePanGesture({
    activeOffsetY: [-12, 12],
    failOffsetX: [-24, 24],
    enabled: !reducedMotion && fontScale <= 1.3 && total > 1,
    onUpdate: (e) => {
      "worklet";
      const blockedUp = at >= total - 1 && e.translationY < 0;
      const blockedDown = at <= 0 && e.translationY > 0;
      y.value = blockedUp || blockedDown ? e.translationY / 5 : e.translationY;
    },
    onDeactivate: (e) => {
      "worklet";
      const dir = resolveSwipe(e.translationY, e.velocityY, H.value);
      const can = dir === 1 ? at < total - 1 : dir === -1 ? at > 0 : false;
      if (dir !== 0 && can) {
        // Fling: the card keeps the finger's velocity and decelerates on a critically damped spring.
        y.value = withSpring(
          -dir * H.value,
          { ...springs.fling, overshootClamping: true, velocity: e.velocityY },
          (done) => {
            if (done) runOnJS(settle)(dir);
          },
        );
      } else y.value = withSpring(0, { ...motion.spring.swipe, velocity: e.velocityY });
    },
  });

  const prevStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value - H.value }],
    opacity: reducedMotion ? 0 : 1,
  }));
  // Stack depth: while the next/previous card slides over it, the current one recedes (scale + dim).
  const curStyle = useAnimatedStyle(() => {
    const p = H.value > 0 ? Math.min(1, Math.abs(y.value) / H.value) : 0;
    return {
      opacity: reducedMotion ? 1 : 1 - 0.45 * p,
      transform: [
        { translateY: y.value < 0 ? y.value * 0.35 : y.value },
        { scale: reducedMotion ? 1 : 1 - 0.07 * p },
      ],
    };
  });
  // Haptic detent when the drag passes the commit distance (and again when it comes back under it).
  useAnimatedReaction(
    () => H.value > 0 && Math.abs(y.value) > H.value * motion.swipe.dismissDistanceRatio,
    (past, was) => {
      if (past && !was) runOnJS(haptic)("press");
    },
  );
  const nextStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value + H.value }],
    opacity: reducedMotion ? 0 : 1,
  }));

  const cur = stories[at];
  const prev = at > 0 ? stories[at - 1] : undefined;
  const nxt = at < total - 1 ? stories[at + 1] : undefined;
  const cards = useMemo(
    () => [
      { s: prev, style: prevStyle, active: false, key: "p" },
      { s: cur, style: curStyle, active: true, key: "c" },
      { s: nxt, style: nextStyle, active: false, key: "n" },
    ],
    [prev, cur, nxt, prevStyle, curStyle, nextStyle],
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <GlassScene>
        <View style={[styles.flex, { paddingTop: insets.top }]}>
          <View style={styles.top}>
            <Icon name="Zap" size={20} color="brand" />
            <AppText variant="h2" accessibilityRole="header" style={styles.flex}>
              {t("p.kisa.title")}
            </AppText>
            {total > 0 ? (
              <AppText variant="labelSm" color="text3" accessibilityLiveRegion="polite">
                {t("p.kisa.position", { current: at + 1, total })}
              </AppText>
            ) : null}
          </View>
          {list.isLoading ? (
            <SkeletonList count={1} />
          ) : list.isError && total === 0 ? (
            <ErrorState onAction={() => void list.refetch()} />
          ) : total === 0 ? (
            <EmptyState body={t("p.kisa.empty")} actionLabel={t("p.kisa.toFeed")} onAction={nav.back} />
          ) : (
            <View style={[styles.flex, { paddingBottom: clearance }]}>
              <GestureDetector gesture={pan}>
                <View
                  style={[styles.deck, { alignItems: "center" }]}
                  onLayout={(e) => {
                    H.value = e.nativeEvent.layout.height;
                    setH(e.nativeEvent.layout.height);
                  }}
                  accessible={false}
                  accessibilityActions={[
                    { name: "increment", label: t("p.kisa.next") },
                    { name: "decrement", label: t("p.kisa.prev") },
                  ]}
                  onAccessibilityAction={(e) => go(e.nativeEvent.actionName === "increment" ? 1 : -1)}
                >
                  {h > 0
                    ? cards.map(({ s, style, active, key }) =>
                        s ? (
                          <Animated.View
                            key={key}
                            style={[styles.layer, style]}
                            pointerEvents={active ? "auto" : "none"}
                          >
                            <View style={styles.col}>
                              <KisaCard
                                story={s}
                                slot={key}
                                active={active}
                                bookmarked={bookmarks.ids.has(s.shortId)}
                                onOpen={() => nav.story(s)}
                                onBookmark={() => bookmarks.onToggle(s)}
                                onShare={() => setShare(s)}
                              />
                            </View>
                          </Animated.View>
                        ) : null,
                      )
                    : null}
                </View>
              </GestureDetector>
              <View style={styles.nav} pointerEvents="box-none">
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={t("p.kisa.prev")}
                  disabled={at === 0}
                  haptic="tap"
                  onPress={() => go(-1)}
                  style={[styles.navBtn, { opacity: at === 0 ? 0.35 : 1 }]}
                >
                  <GlassSurface
                    tier="icon"
                    material="lite"
                    interactive
                    radius={22}
                    style={styles.navBtn}
                    pointerEvents="none"
                  >
                    <Icon name="ArrowUp" size={22} color="text1" />
                  </GlassSurface>
                </PressableScale>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={t("p.kisa.next")}
                  disabled={at >= total - 1}
                  haptic="tap"
                  onPress={() => go(1)}
                  style={[
                    styles.navBtn,
                    { backgroundColor: colors.brand, opacity: at >= total - 1 ? 0.35 : 1 },
                  ]}
                >
                  <Icon name="ChevronDown" size={22} color="brandContrast" />
                </PressableScale>
              </View>
              {at >= total - 1 && !list.hasNextPage ? (
                <View style={styles.end}>
                  <Button variant="ghost" label={t("p.kisa.end")} onPress={() => router.navigate("/")} />
                </View>
              ) : null}
            </View>
          )}
          <ShareSheet
            input={
              share
                ? {
                    shortId: share.shortId,
                    headline: share.headline.text,
                    path: share.path,
                    subject: "story",
                  }
                : null
            }
            visible={!!share}
            onClose={() => setShare(null)}
          />
        </View>
      </GlassScene>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 8 },
  deck: { flex: 1, overflow: "hidden" },
  layer: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0, alignItems: "center" },
  col: { flex: 1, width: "100%", maxWidth: 600 },
  nav: { position: "absolute", end: 16, top: 12, gap: 8 },
  navBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  end: { position: "absolute", bottom: 80, start: 0, end: 0, alignItems: "center" },
});
