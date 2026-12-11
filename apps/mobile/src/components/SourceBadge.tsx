import type { SourceRef } from "@ada/shared";
import { Image as ExpoImage } from "expo-image";
import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme";
import { resolveImageUrl } from "./AdaImage";
import { AppText } from "./AppText";

export interface SourceBadgeProps {
  source: Pick<SourceRef, "name" | "shortName" | "logoUrl">;
  /** 22 (cards) or 32 (article pages). */
  size?: 22 | 32;
  /** Show the name next to the logo (default true). */
  showName?: boolean;
  /** Use the short name (tight rows). */
  short?: boolean;
  /** Name colour override (e.g. onImage over photos). */
  nameColor?: string;
}

/** Rounded-square logo (or initial on brandSoft) + source name. Never colour-coded by editorial stance. */
export function SourceBadge({ source, size = 22, showName = true, short, nameColor }: SourceBadgeProps) {
  const { colors, radii } = useTheme();
  const name = short ? source.shortName : source.name;
  const initial = name.trim().slice(0, 1).toLocaleUpperCase("tr-TR");
  return (
    <View style={styles.row} accessible accessibilityLabel={source.name}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size === 22 ? radii.xs + 2 : radii.sm,
          overflow: "hidden",
          backgroundColor: colors.brandSoft,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {source.logoUrl ? (
          <ExpoImage
            source={{ uri: resolveImageUrl(source.logoUrl) }}
            contentFit="cover"
            style={StyleSheet.absoluteFill}
            accessible={false}
          />
        ) : (
          <AppText
            variant="labelSm"
            color="brandSoftText"
            style={{ fontSize: size === 22 ? 11 : 15, lineHeight: size === 22 ? 14 : 20 }}
            maxFontSizeMultiplier={1}
          >
            {initial}
          </AppText>
        )}
      </View>
      {showName ? (
        <AppText variant="labelSm" color={nameColor ?? "text1"} numberOfLines={1} style={styles.name}>
          {name}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  name: { flexShrink: 1 },
});
