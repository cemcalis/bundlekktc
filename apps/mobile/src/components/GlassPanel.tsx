import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import { useFirstRenderOnly } from "@/lib/motion";
import { useTheme } from "@/theme";
import { GlassSurface } from "./Glass";
import { PressableScale, type PressableScaleProps } from "./Pressable";

export interface GlassPanelProps {
  children: ReactNode;
  /** Category / game colour: tints the glass (Liquid Glass tint on iOS, hairline wash elsewhere). */
  tint?: string;
  radius?: number;
  padding?: number;
  style?: StyleProp<ViewStyle>;
  /** `lite` (default): blur/Liquid Glass where available, translucent wash on Android without a target. `solid` for long lists. */
  material?: "lite" | "solid";
  /** Entrance stagger: first render of `scope` only (never replays in recycled cells or on revisit). */
  enter?: { scope: string; index: number };
  /** Makes the whole panel one press target. */
  onPress?: PressableScaleProps["onPress"];
  accessibilityLabel?: string;
  accessibilityRole?: PressableScaleProps["accessibilityRole"];
  haptic?: PressableScaleProps["haptic"];
}

function Body({ children, tint, radius, padding, style, material = "lite" }: GlassPanelProps) {
  const { radii, colors } = useTheme();
  return (
    <GlassSurface
      tint={tint}
      radius={radius ?? radii.xl}
      interactive={false}
      material={material}
      // Hairline edge: a pale wash on a pale backdrop otherwise melts into it (no visible card boundary).
      style={[
        { padding: padding ?? 16, gap: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
        style as ViewStyle,
      ]}
    >
      {children}
    </GlassSurface>
  );
}

function Staged({ scope, index, children }: { scope: string; index: number; children: ReactNode }) {
  const entering = useFirstRenderOnly(scope, index);
  return <Animated.View entering={entering}>{children}</Animated.View>;
}

/**
 * Content card in the glass language: tinted material + legibility wash (AA text inside, see
 * theme/glass-math.ts), optional press spring and first-render entrance. Use instead of
 * `surface + border` cards on Aura/photo backdrops.
 */
export function GlassPanel(props: GlassPanelProps) {
  const { enter, onPress, accessibilityLabel, accessibilityRole = "button", haptic } = props;
  const inner = onPress ? (
    <PressableScale
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      haptic={haptic}
      onPress={onPress}
    >
      <Body {...props} />
    </PressableScale>
  ) : (
    <Body {...props} />
  );
  return enter ? (
    <Staged scope={enter.scope} index={enter.index}>
      {inner}
    </Staged>
  ) : (
    inner
  );
}
