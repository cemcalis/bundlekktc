import type { ReactNode } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { AppText, Icon, type IconName, PressableScale } from "@/components";
import { useTheme } from "@/theme";

const THUMB = "#FFFFFF"; // ada-allow-color
export function Group({ title, children }: { title: string; children: ReactNode }) {
  const { colors, radii } = useTheme();
  return (
    <View style={styles.group}>
      <AppText variant="overline" color="text3" accessibilityRole="header" style={styles.groupTitle}>
        {title}
      </AppText>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

export function Block({ children, first }: { children: ReactNode; first?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.block,
        first ? null : { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
      ]}
    >
      {children}
    </View>
  );
}

export function SwitchRow({
  label,
  hint,
  value,
  onChange,
  first,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  first?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Block first={first}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <AppText variant="label">{label}</AppText>
          {hint ? (
            <AppText variant="caption" color="text2">
              {hint}
            </AppText>
          ) : null}
        </View>
        <Switch
          value={value}
          disabled={disabled}
          onValueChange={onChange}
          trackColor={{ true: colors.brand, false: colors.borderStrong }}
          thumbColor={THUMB}
          accessibilityLabel={label}
        />
      </View>
    </Block>
  );
}

export function NavRow({
  icon,
  label,
  hint,
  onPress,
  first,
  external,
  destructive,
}: {
  icon?: IconName;
  label: string;
  hint?: string;
  onPress: () => void;
  first?: boolean;
  external?: boolean;
  destructive?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Block first={first}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        compact
        style={styles.row}
      >
        {icon ? <Icon name={icon} size={20} color={destructive ? "breaking" : "text2"} /> : null}
        <View style={styles.flex}>
          <AppText variant="body" color={destructive ? "breaking" : "text1"}>
            {label}
          </AppText>
          {hint ? (
            <AppText variant="caption" color="text3">
              {hint}
            </AppText>
          ) : null}
        </View>
        <Icon
          name={external ? "ExternalLink" : "ChevronRight"}
          size={external ? 16 : 18}
          color={colors.text3}
          directional={!external}
        />
      </PressableScale>
    </Block>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  group: { gap: 8 },
  groupTitle: { paddingHorizontal: 4 },
  card: { borderWidth: 1, overflow: "hidden" },
  block: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 40 },
});
