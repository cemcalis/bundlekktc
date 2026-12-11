import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { AURA_ALPHA, useTheme, withAlpha } from "@/theme";

/**
 * Ambient backdrop for glass screens (Store, Games, onboarding): ONE soft wash of the category / game colour behind the
 * top of the content so glass panels have something to refract. The base stays pure white / black: without a `tint`
 * nothing is drawn. Static and `pointerEvents="none"`: no animation cost, nothing to disable for reduced motion. The
 * alpha (AURA_ALPHA) is low enough that `text1`/`text2` on the plain background keep AA.
 */
export function Aura({
  tint,
  style,
}: {
  /** Wash colour (category / game colour). */
  tint?: string;
  style?: ViewStyle;
}) {
  const { isDark } = useTheme();
  if (!tint) return null;
  const a = isDark ? AURA_ALPHA.dark : AURA_ALPHA.light;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, style]}>
      <LinearGradient
        colors={[withAlpha(tint, a), withAlpha(tint, 0)]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.pool, styles.top]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: "hidden" },
  // Full-width bands fading to transparent: no visible shape edge, just a colour wash.
  pool: { position: "absolute", start: 0, end: 0, height: 380 },
  top: { top: 0 },
});
