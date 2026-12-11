import { StyleSheet, View } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { AppText, Icon, PressableScale } from "@/components";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

/** 'n yeni haber' pill: springs in over the list, scrolls to top and applies the fresh list on tap. */
export function NewPill({ count, onPress, top }: { count: number; onPress: () => void; top: number }) {
  const t = useT();
  const { colors, radii, shadow, reducedMotion, motion } = useTheme();
  if (count <= 0) return null;
  return (
    <Animated.View
      entering={
        reducedMotion
          ? undefined
          : FadeInUp.springify().damping(motion.spring.pill.damping).stiffness(motion.spring.pill.stiffness)
      }
      exiting={reducedMotion ? undefined : FadeOutUp.duration(motion.duration.fast)}
      style={[styles.wrap, { top }]}
      pointerEvents="box-none"
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t("feed.newStories", { count })}
        haptic="tap"
        onPress={onPress}
        style={[styles.pill, { backgroundColor: colors.brand, borderRadius: radii.pill }, shadow(3)]}
      >
        <View style={styles.up}>
          <Icon name="ArrowUpRight" size={16} color="brandContrast" />
        </View>
        <AppText variant="labelSm" color="brandContrast">
          {t("feed.newStories", { count })}
        </AppText>
      </PressableScale>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", start: 0, end: 0, alignItems: "center", zIndex: 5 },
  pill: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 16 },
  up: { transform: [{ rotate: "-45deg" }] },
});
