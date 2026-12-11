import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { type LayoutChangeEvent, StyleSheet, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import { signalHeroReady } from "@/lib/motion";
import { useTheme, withAlpha } from "@/theme";

export interface ParallaxHeroProps {
  /** Scroll offset of the page the hero belongs to. */
  scrollY: SharedValue<number>;
  /** Story id: tells the card -> Story clone (HeroTransitionHost) that this hero is in place. */
  originId?: string;
  children: ReactNode;
  /** Hero height. */
  height: number;
}

/**
 * Parallax hero: the image drifts at half speed while scrolling up, stretches (scale) when overscrolled
 * downwards, and fades slightly as it leaves. Entering from a card, the photo clone in
 * `HeroTransitionHost` flies to this rectangle; once this hero has laid out it tells the host
 * (`signalHeroReady`) so the clone can crossfade away. All transform/opacity.
 */
export function ParallaxHero({ scrollY, originId, children, height }: ParallaxHeroProps) {
  const { colors } = useTheme();
  const onLayout = (_e: LayoutChangeEvent) => signalHeroReady(originId);

  const style = useAnimatedStyle(() => {
    const y = scrollY.value;
    return {
      opacity: interpolate(y, [0, height], [1, 0.55], Extrapolation.CLAMP),
      transform: [
        {
          translateY: interpolate(
            y,
            [-height, 0, height],
            [-height / 2, 0, height * 0.5],
            Extrapolation.CLAMP,
          ),
        },
        { scaleY: interpolate(y, [-height, 0], [1.6, 1], Extrapolation.CLAMP) },
      ],
    };
  });
  return (
    <View style={{ height, overflow: "hidden" }} onLayout={onLayout}>
      <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>
      {/* Dissolves the photo into the page background (not parallaxed, so the seam never moves). */}
      <LinearGradient
        pointerEvents="none"
        colors={[withAlpha(colors.bg, 0), colors.bg]}
        style={styles.fade}
      />
    </View>
  );
}

const styles = StyleSheet.create({ fade: { position: "absolute", start: 0, end: 0, bottom: 0, height: 64 } });
