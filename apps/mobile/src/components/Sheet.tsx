import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "@/i18n";
import { haptic } from "@/lib/haptics";
import { createDetent, rubberBand } from "@/lib/motion";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { BlurTargetProvider, GlassSurface } from "./Glass";
import { Icon } from "./Icon";
import { PressableScale } from "./Pressable";

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Pinned footer (e.g. the primary "Orijinali oku" button). */
  footer?: ReactNode;
  /** Max height as a fraction of the window (default 0.88). */
  maxHeightRatio?: number;
}

/**
 * Bottom sheet: grabber, optional title, scrollable body, pinned footer. Slides up with the `sheet`
 * spring and a fading scrim; drag down to dismiss (rubber band upwards). Reduced motion: fade only.
 * Web/tablet: centred card capped at 560 pt.
 */
export function Sheet({ visible, onClose, title, children, footer, maxHeightRatio = 0.88 }: SheetProps) {
  const { colors, radii, motion, reducedMotion } = useTheme();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const y = useSharedValue(winH);
  const fade = useSharedValue(0);

  const finish = useCallback(() => setMounted(false), []);
  const open = useCallback(() => {
    fade.value = withTiming(1, { duration: motion.duration.base });
    if (reducedMotion) y.value = withTiming(0, { duration: motion.duration.fast });
    else y.value = withSpring(0, motion.spring.sheet);
  }, [fade, y, motion, reducedMotion]);
  const close = useCallback(() => {
    fade.value = withTiming(0, { duration: motion.duration.base });
    y.value = reducedMotion
      ? withTiming(winH, { duration: motion.duration.fast }, (done) => done && runOnJS(finish)())
      : withTiming(winH, { duration: motion.duration.base }, (done) => done && runOnJS(finish)());
  }, [fade, y, motion, reducedMotion, winH, finish]);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      y.value = reducedMotion ? 0 : winH;
      fade.value = 0;
      requestAnimationFrame(open);
    } else if (mounted) close();
  }, [visible, y, reducedMotion, fade, winH, open, mounted, close]);

  // Detent tick when the drag crosses the dismiss threshold (and again when it comes back).
  const detent = useMemo(() => createDetent(110, () => haptic("press")), []);
  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    onUpdate: (e) => {
      "worklet";
      // Downwards follows the finger 1:1; upwards is rubber-banded (resistance grows with distance).
      y.value = e.translationY > 0 ? e.translationY : rubberBand(e.translationY, 56);
      fade.value = Math.max(0.15, 1 - Math.max(0, e.translationY) / (winH * 0.9));
      runOnJS(detent)(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      "worklet";
      if (e.translationY > 110 || e.velocityY > 900) {
        runOnJS(haptic)("swipeCommit");
        runOnJS(onClose)();
      } else {
        y.value = withSpring(0, { ...motion.spring.sheet, velocity: e.velocityY });
        fade.value = withTiming(1, { duration: motion.duration.fast });
      }
    },
  });

  const panel = useAnimatedStyle(() => ({
    transform: [{ translateY: reducedMotion ? 0 : y.value }],
    opacity: reducedMotion ? fade.value : 1,
  }));
  const scrim = useAnimatedStyle(() => ({ opacity: fade.value }));

  if (!mounted) return null;
  return (
    <Modal
      transparent
      visible
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={styles.root}>
        {/* A modal lives in its own window: never inherit a screen's Android blur target. */}
        <BlurTargetProvider value={null}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }, scrim]}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t("a.common.close")}
            />
          </Animated.View>
          <Animated.View accessibilityViewIsModal style={[styles.panel, panel]}>
            <GlassSurface
              floating
              radius={radii.xl}
              clipStyle={{ borderBottomStartRadius: 0, borderBottomEndRadius: 0 }}
              style={[
                styles.glass,
                { maxHeight: winH * maxHeightRatio, paddingBottom: Math.max(insets.bottom, 12) },
              ]}
            >
              <GestureDetector gesture={pan}>
                <View style={styles.head} accessible accessibilityLabel={t("a.sheet.grabber")}>
                  <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />
                  <View style={styles.titleRow}>
                    <AppText variant="h3" accessibilityRole="header" style={styles.title} numberOfLines={2}>
                      {title ?? ""}
                    </AppText>
                    <PressableScale
                      accessibilityRole="button"
                      accessibilityLabel={t("a.common.close")}
                      onPress={onClose}
                      style={styles.close}
                    >
                      <Icon name="X" size={20} color="text2" />
                    </PressableScale>
                  </View>
                </View>
              </GestureDetector>
              <ScrollView
                bounces={false}
                contentContainerStyle={styles.body}
                showsVerticalScrollIndicator={false}
                style={styles.scroll}
              >
                {children}
              </ScrollView>
              {footer ? <View style={styles.footer}>{footer}</View> : null}
            </GlassSurface>
          </Animated.View>
        </BlurTargetProvider>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end", alignItems: "center" },
  panel: { width: "100%", maxWidth: Platform.OS === "web" ? 560 : 720 },
  glass: { width: "100%" },
  head: { paddingTop: 8, paddingHorizontal: 20 },
  grabber: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, opacity: 0.6 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48 },
  title: { flex: 1 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginEnd: -10 },
  scroll: { flexGrow: 0 },
  body: { paddingHorizontal: 20, paddingBottom: 12, gap: 12 },
  footer: { paddingHorizontal: 20, paddingTop: 8 },
});
