import { type ReactNode, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { timings } from "@/lib/motion";
import { useTheme } from "@/theme";

/**
 * Skeleton -> content crossfade. While `ready` is false the skeleton shows; when it flips, the content
 * fades in (and lifts 6 pt) while the skeleton fades out underneath, then the skeleton unmounts. If
 * `ready` is already true on mount nothing animates (cached content must not flash). Reduced motion:
 * plain swap.
 */
export function Reveal({
  ready,
  skeleton,
  children,
}: {
  ready: boolean;
  skeleton: ReactNode;
  children: ReactNode;
}) {
  const { reducedMotion } = useTheme();
  const [mountedSkeleton, setMountedSkeleton] = useState(!ready);
  const p = useSharedValue(ready ? 1 : 0);
  useEffect(() => {
    if (!ready) {
      setMountedSkeleton(true);
      p.value = 0;
      return;
    }
    if (reducedMotion || !mountedSkeleton) {
      p.value = 1;
      setMountedSkeleton(false);
      return;
    }
    p.value = withTiming(1, { duration: timings.crossfade }, (done) => {
      if (done) runOnJS(setMountedSkeleton)(false);
    });
  }, [ready, reducedMotion, p, mountedSkeleton]);
  const content = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: (1 - p.value) * 6 }],
  }));
  const sk = useAnimatedStyle(() => ({ opacity: 1 - p.value }));
  return (
    <View>
      {ready ? <Animated.View style={content}>{children}</Animated.View> : null}
      {mountedSkeleton ? (
        <Animated.View pointerEvents="none" style={[ready ? StyleSheet.absoluteFill : null, sk]}>
          {skeleton}
        </Animated.View>
      ) : null}
    </View>
  );
}
