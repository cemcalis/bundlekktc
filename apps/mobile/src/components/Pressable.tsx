import { motion } from "@ada/tokens";
import { type ReactNode, useCallback } from "react";
import {
  type GestureResponderEvent,
  type PressableProps,
  Pressable as RNPressable,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { type HapticKind, haptic } from "@/lib/haptics";
import { useTheme } from "@/theme";

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);

export interface PressableScaleProps extends Omit<PressableProps, "style" | "children"> {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Compact rows scale to 0.97 instead of 0.98. */
  compact?: boolean;
  /** Haptic fired on press (DESIGN haptic map). Off by default for cards. */
  haptic?: HapticKind;
}

/**
 * Pressable with the design-system press animation: spring scale (0.98 / 0.97 compact); with reduced
 * motion it dims to 0.85 opacity instead. Always set `accessibilityRole` and `accessibilityLabel`.
 */
export function PressableScale({
  children,
  style,
  compact,
  haptic: kind,
  onPress,
  onPressIn,
  onPressOut,
  hitSlop,
  ...rest
}: PressableScaleProps) {
  const { isSenior, minTap, reducedMotion: reduced } = useTheme();
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const target = compact ? motion.press.scaleCompact : motion.press.scale;

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }], opacity: opacity.value }));

  const handleIn = useCallback(
    (e: GestureResponderEvent) => {
      if (reduced) opacity.value = withTiming(0.85, { duration: motion.duration.instant });
      else scale.value = withSpring(target, motion.spring.press);
      onPressIn?.(e);
    },
    [reduced, scale, opacity, target, onPressIn],
  );
  const handleOut = useCallback(
    (e: GestureResponderEvent) => {
      if (reduced) opacity.value = withTiming(1, { duration: motion.duration.fast });
      else scale.value = withSpring(1, motion.spring.press);
      onPressOut?.(e);
    },
    [reduced, scale, opacity, onPressOut],
  );
  const handlePress = useCallback(
    (e: GestureResponderEvent) => {
      if (kind) haptic(kind);
      onPress?.(e);
    },
    [kind, onPress],
  );

  return (
    <AnimatedPressable
      {...rest}
      hitSlop={hitSlop ?? { top: 6, bottom: 6, left: 6, right: 6 }}
      onPress={handlePress}
      onPressIn={handleIn}
      onPressOut={handleOut}
      style={[animated, isSenior ? { minHeight: minTap } : null, style]}
    >
      {children}
    </AnimatedPressable>
  );
}
