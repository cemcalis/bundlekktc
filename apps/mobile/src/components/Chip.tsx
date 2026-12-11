import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { PressableScale } from "./Pressable";

export interface ChipProps {
  label: string;
  /** choice: selected = brandSoft + brand border. follow: selected = solid brand + check. filter: shows count. */
  variant?: "choice" | "follow" | "filter";
  selected?: boolean;
  count?: number;
  icon?: IconName;
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}

/** 36 pt pill (44 pt touch target through hit slop). Selection fires the `tap` haptic. */
export function Chip({
  label,
  variant = "choice",
  selected = false,
  count,
  icon,
  disabled,
  onPress,
  accessibilityLabel,
}: ChipProps) {
  const { colors, radii } = useTheme();
  const solid = variant === "follow" && selected;
  // Resting chips are a quiet white pill with a hairline (the label carries the meaning); the heavy 3:1
  // outline made every chip row look like a form. Selection stays unmistakable: tint + brand border + check.
  const bg = solid ? colors.brand : selected ? colors.brandSoft : colors.surface;
  const border = solid ? colors.brand : selected ? colors.brand : colors.border;
  const fg = solid ? "brandContrast" : selected ? "brandSoftText" : "text1";
  const glyph: IconName | undefined = variant === "follow" ? (selected ? "Check" : "Plus") : icon;
  return (
    <PressableScale
      accessibilityRole={variant === "follow" ? "button" : "checkbox"}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, checked: selected, disabled }}
      disabled={disabled}
      haptic="tap"
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
      style={[
        styles.chip,
        { backgroundColor: bg, borderColor: border, borderRadius: radii.pill, opacity: disabled ? 0.45 : 1 },
      ]}
    >
      {glyph ? <Icon name={glyph} size={16} color={fg} /> : null}
      <AppText variant="labelSm" color={fg} numberOfLines={1}>
        {label}
      </AppText>
      {variant === "filter" && count !== undefined ? (
        <View
          style={[
            styles.count,
            { backgroundColor: selected ? colors.brand : colors.bgSunken, borderRadius: radii.pill },
          ]}
        >
          <AppText variant="caption" color={selected ? "brandContrast" : "text2"} style={styles.countText}>
            {count}
          </AppText>
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  count: { minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  countText: { fontSize: 11, lineHeight: 14 },
});
