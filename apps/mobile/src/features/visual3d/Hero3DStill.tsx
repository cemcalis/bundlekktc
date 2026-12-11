import { Image } from "expo-image";
import { Platform, StyleSheet, View } from "react-native";
import { useReducedMotion, useTheme } from "@/theme";
import { canLoop } from "./loop-policy";

/**
 * The Blender glass mark for onboarding and splash-like moments. Pre-rendered on purpose (no live GL on the phone):
 * a 640 px still, or the 2 s seamless sway loop (animated WebP with alpha, about 100 KB) when motion is welcome.
 * Still only in Kolay mod, with Reduce Motion, and on Android older than API 30. Decorative, hidden from VoiceOver/TalkBack.
 */
const STILL = {
  light: require("../../../assets/3d/mark-light.webp"),
  dark: require("../../../assets/3d/mark-dark.webp"),
};
const LOOP = {
  light: require("../../../assets/3d/mark-loop-light.webp"),
  dark: require("../../../assets/3d/mark-loop-dark.webp"),
};

export function Hero3DStill({ height = 168 }: { height?: number }) {
  const { isDark, isSenior } = useTheme();
  const reduced = useReducedMotion();
  const key = isDark ? "dark" : "light";
  const animated = canLoop({ reduced, senior: isSenior, os: Platform.OS, api: Platform.Version });
  return (
    <View style={[styles.box, { height }]} accessible={false} importantForAccessibility="no-hide-descendants">
      <Image
        source={animated ? LOOP[key] : STILL[key]}
        placeholder={STILL[key]}
        contentFit="contain"
        autoplay={animated}
        transition={animated ? 0 : 200}
        style={styles.img}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: "center", alignSelf: "stretch" },
  img: { aspectRatio: 4 / 3, height: "100%" },
});
