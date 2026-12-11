import { type ReactNode, useId } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { Aura } from "./Aura";
import { BlurSource, BlurTargetProvider, blurTargetRef } from "./Glass";

/**
 * Screen backdrop for the glass language: an `Aura` wash that is also the Android blur target.
 *
 * Android (expo-blur / Dimezis) can only blur a *sibling* `BlurTargetView`, never an ancestor, so a
 * card inside a ScrollView cannot blur the scroll content. A static Aura behind the list can be
 * targeted: `GlassSurface`s below this scene (via `BlurTargetProvider`) blur it for real. iOS and web do not
 * need the target (UIGlassEffect / backdrop-filter see through by themselves) and render the same
 * wash. Cards use `material="lite"` so a missing target (reduce transparency off, API < 31) falls back to
 * a translucent wash instead of the opaque recipe.
 */
export function GlassScene({
  tint,
  children,
  style,
}: {
  /** Colour of the top Aura band (game / category colour). */
  tint?: string;
  children: ReactNode;
  style?: ViewStyle;
}) {
  const name = `scene-${useId()}`;
  return (
    <View style={[styles.flex, style]}>
      <BlurSource name={name} style={StyleSheet.absoluteFill}>
        <Aura tint={tint} />
      </BlurSource>
      <BlurTargetProvider value={blurTargetRef(name)}>{children}</BlurTargetProvider>
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
