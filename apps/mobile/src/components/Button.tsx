import { ActivityIndicator, StyleSheet } from "react-native";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { PressableScale } from "./Pressable";

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "ghost";
  icon?: IconName;
  /** Icon after the label (outbound links). */
  iconEnd?: IconName;
  loading?: boolean;
  disabled?: boolean;
  /** Stretch to the container width. */
  block?: boolean;
  accessibilityLabel?: string;
}

/** Pill button, 48 pt high. Primary = brand fill (actions); secondary = outlined; ghost = text only. */
export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  iconEnd,
  loading,
  disabled,
  block,
  accessibilityLabel,
}: ButtonProps) {
  const { colors, radii } = useTheme();
  const primary = variant === "primary";
  const fg = primary ? "brandContrast" : "brand";
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.btn,
        block ? styles.block : null,
        {
          borderRadius: radii.pill,
          backgroundColor: primary ? colors.brand : "transparent",
          borderWidth: variant === "secondary" ? 1.5 : 0,
          borderColor: colors.brand,
          opacity: disabled ? 0.45 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors[fg]} />
      ) : icon ? (
        <Icon name={icon} size={18} color={fg} />
      ) : null}
      <AppText variant="label" color={fg} numberOfLines={1}>
        {label}
      </AppText>
      {iconEnd ? <Icon name={iconEnd} size={18} color={fg} directional={iconEnd === "ChevronRight"} /> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 48,
    paddingHorizontal: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  block: { alignSelf: "stretch" },
});
