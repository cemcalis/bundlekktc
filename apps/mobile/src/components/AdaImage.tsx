import type { ImageRef } from "@ada/shared";
import { Image as ExpoImage } from "expo-image";
import { useState } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { useI18n } from "@/i18n";
import { API_URL } from "@/lib/env";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { CategoryArt } from "./CategoryArt";
import { PressableScale } from "./Pressable";

/** API image refs are signed proxy URLs, sometimes relative to the API origin. */
export const resolveImageUrl = (src: string): string => (src.startsWith("/") ? `${API_URL}${src}` : src);

export interface AdaImageProps {
  image: ImageRef | null | undefined;
  /** Category slug for the generative fallback. */
  category: string;
  /** width / height, e.g. 16 / 10. Omit to fill the parent. */
  aspectRatio?: number;
  style?: ViewStyle;
  priority?: "low" | "normal" | "high";
  /** FlashList recycling: pass the story id. */
  recyclingKey?: string;
  noFallbackIcon?: boolean;
}

/**
 * Story image: expo-image with thumbhash placeholder + dominant-colour backdrop; falls back to the
 * generative category art when there is no image or it fails; sensitive images stay blurred until tapped.
 */
export function AdaImage({
  image,
  category,
  aspectRatio,
  style,
  priority,
  recyclingKey,
  noFallbackIcon,
}: AdaImageProps) {
  const { colors, reducedMotion, onImage } = useTheme();
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const box: ViewStyle = {
    ...(aspectRatio ? { aspectRatio } : { flex: 1 }),
    overflow: "hidden",
    backgroundColor: image?.dominantColor ?? colors.bgSunken,
  };

  if (!image || failed) {
    return (
      <View style={[box, style]}>
        <CategoryArt category={category} noIcon={noFallbackIcon} />
      </View>
    );
  }
  const hidden = image.sensitive && !revealed;
  return (
    <View style={[box, style]}>
      <ExpoImage
        source={{ uri: resolveImageUrl(image.src) }}
        placeholder={image.thumbhash ? { thumbhash: image.thumbhash } : undefined}
        contentFit="cover"
        transition={reducedMotion ? 0 : 220}
        recyclingKey={recyclingKey}
        priority={priority}
        blurRadius={hidden ? 40 : 0}
        accessibilityLabel={hidden ? undefined : image.alt}
        accessible={!hidden}
        onError={() => setFailed(true)}
        style={StyleSheet.absoluteFill}
      />
      {hidden ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`${t("sensitive.label")}. ${t("sensitive.tapToShow")}`}
          onPress={() => setRevealed(true)}
          style={[StyleSheet.absoluteFill, styles.veil, { backgroundColor: colors.overlay }]}
        >
          <AppText variant="label" color={onImage} style={styles.veilText}>
            {t("sensitive.label")}
          </AppText>
          <AppText variant="caption" color={onImage}>
            {t("sensitive.tapToShow")}
          </AppText>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  veil: { alignItems: "center", justifyContent: "center", gap: 2 },
  veilText: { textAlign: "center" },
});
