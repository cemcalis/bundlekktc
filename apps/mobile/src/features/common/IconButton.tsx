import { StyleSheet } from "react-native";
import { Icon, type IconName, PressableScale } from "@/components";
import { useTheme } from "@/theme";

/** 44 pt icon-only button with a mandatory accessible label. */
export function IconButton({
  icon,
  label,
  onPress,
  active,
  fill,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  fill?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      haptic="tap"
      disabled={disabled}
      onPress={onPress}
      style={[styles.btn, disabled ? styles.disabled : null]}
    >
      <Icon name={icon} size={22} color={active ? "brand" : colors.text1} fill={fill} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22 },
  disabled: { opacity: 0.4 },
});
