import { Image as ExpoImage } from "expo-image";
import { usePathname } from "expo-router";
import { memo, useEffect, useRef } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { endHero, type HeroTransition, heroGeometry, springs, useHeroTransition } from "@/lib/motion";
import { useLayoutClass, useTheme } from "@/theme";

/** Story hero height: must match `heroH` in StoryScreen (300 phone / 340 tablet, plus the top inset). */
export const storyHeroHeight = (isTablet: boolean, insetTop: number) => (isTablet ? 340 : 300) + insetTop;

/** Gives up (and fades the clone out) when the app did not navigate to a story within this time. */
const NAV_GUARD_MS = 900;
/** Longest the landed clone waits for the real hero to lay out before it fades anyway. */
const READY_GUARD_MS = 1400;
const FADE_MS = 200;

const Clone = memo(function Clone({ t }: { t: HeroTransition }) {
  const { width: W } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { isTablet } = useLayoutClass();
  const path = usePathname();
  const target = { x: 0, y: 0, width: W, height: storyHeroHeight(isTablet, insets.top) };
  const g = heroGeometry(t.origin, target, t.meta.width / t.meta.height);
  const { a0, b0, dx, dy, su } = g;
  const p = useSharedValue(0);
  const fade = useSharedValue(0);
  const started = useRef(false);
  const landed = useRef(false);
  const fading = useRef(false);
  const readyRef = useRef(t.ready);
  readyRef.current = t.ready;
  const pathRef = useRef(path);
  pathRef.current = path;

  const fadeOut = () => {
    if (fading.current) return;
    fading.current = true;
    fade.value = withTiming(0, { duration: FADE_MS }, (done) => {
      if (done) runOnJS(endHero)(t.seq);
    });
  };
  const maybeFade = () => {
    if (landed.current && readyRef.current) fadeOut();
  };

  // The clone stays invisible (the card still shows the same photo) until its own copy of the image has
  // decoded, so the first frame never flashes a blank rectangle; 160 ms cap for slow decodes.
  const start = () => {
    if (started.current) return;
    started.current = true;
    fade.value = 1;
    p.value = withSpring(1, springs.hero, (done) => {
      if (done) runOnJS(onLanded)();
    });
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per transition (remounted by seq)
  useEffect(() => {
    const warm = setTimeout(start, 160);
    const nav = setTimeout(() => {
      if (!pathRef.current.startsWith("/story")) fadeOut();
    }, NAV_GUARD_MS);
    return () => {
      clearTimeout(warm);
      clearTimeout(nav);
    };
  }, []);
  const onLanded = () => {
    landed.current = true;
    maybeFade();
  };
  // The Story hero laid out: fade as soon as the clone has landed (or immediately if it already had).
  // biome-ignore lint/correctness/useExhaustiveDependencies: maybeFade reads refs
  useEffect(() => {
    if (t.ready) maybeFade();
  }, [t.ready]);
  // Safety: landed but the hero never reported.
  // biome-ignore lint/correctness/useExhaustiveDependencies: single timer per mount
  useEffect(() => {
    const id = setTimeout(() => {
      if (landed.current) fadeOut();
    }, READY_GUARD_MS);
    return () => clearTimeout(id);
  }, []);

  const outer = useAnimatedStyle(() => {
    const q = p.value;
    return {
      opacity: fade.value,
      transform: [
        { translateX: (1 - q) * dx },
        { translateY: (1 - q) * dy },
        { scaleX: a0 + (1 - a0) * q },
        { scaleY: b0 + (1 - b0) * q },
      ],
    };
  });
  const inner = useAnimatedStyle(() => {
    const q = p.value;
    const s = su + (1 - su) * q;
    const a = a0 + (1 - a0) * q;
    const b = b0 + (1 - b0) * q;
    return { transform: [{ scaleX: s / a }, { scaleY: s / b }] };
  });
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.clip,
        {
          left: target.x, // ada-allow-physical: measureInWindow coordinates are left-based in RTL too
          top: target.y,
          width: target.width,
          height: target.height,
          backgroundColor: t.meta.color ?? undefined,
        },
        outer,
      ]}
    >
      <Animated.View
        style={[
          styles.img,
          {
            left: (target.width - g.cover.width) / 2, // ada-allow-physical: centred inside the physical clip
            top: (target.height - g.cover.height) / 2,
            width: g.cover.width,
            height: g.cover.height,
          },
          inner,
        ]}
      >
        <ExpoImage
          source={{ uri: t.meta.uri }}
          contentFit="fill"
          transition={0}
          onLoad={start}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </Animated.View>
  );
});

/**
 * Card -> Story hero clone, mounted once above the root Stack. Starts when a card records its image rect
 * (`rememberOrigin(..., meta)`), springs the photo to the Story hero rect (transform + opacity only), then
 * crossfades into the real hero (`signalHeroReady`). No-op with reduced motion; cancels itself if the tap
 * did not lead to a story route.
 */
export function HeroTransitionHost() {
  const t = useHeroTransition();
  const { reducedMotion } = useTheme();
  useEffect(() => {
    if (t && reducedMotion) endHero(t.seq);
  }, [t, reducedMotion]);
  if (!t || reducedMotion) return null;
  return (
    <View pointerEvents="none" style={styles.host}>
      <Clone key={t.seq} t={t} />
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", top: 0, bottom: 0, start: 0, end: 0, zIndex: 1000, elevation: 1000 },
  clip: { position: "absolute", overflow: "hidden" },
  img: { position: "absolute" },
});
