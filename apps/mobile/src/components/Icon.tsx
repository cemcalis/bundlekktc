import { View } from "react-native";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";
import { type IconName, registry } from "./icons";

export interface IconProps {
  name: IconName;
  size?: 16 | 18 | 20 | 24 | 28 | number;
  /** Token colour key (default text1) or any colour string. */
  color?: keyof ReturnType<typeof useTheme>["colors"] | (string & {});
  strokeWidth?: number;
  /** Mirror in RTL (chevrons, arrows that point along the reading direction). */
  directional?: boolean;
  fill?: boolean;
}

/** Lucide icon with token colour, optional RTL mirroring and decorative-by-default a11y. */
export function Icon({ name, size = 20, color = "text1", strokeWidth, directional, fill }: IconProps) {
  const { colors } = useTheme();
  const { isRTL } = useI18n();
  const Glyph = registry[name];
  const c = (colors as Record<string, string>)[color] ?? color;
  const sw = strokeWidth ?? (size >= 24 ? 1.75 : 2);
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={directional && isRTL ? { transform: [{ scaleX: -1 }] } : undefined}
    >
      <Glyph size={size} color={c} strokeWidth={sw} fill={fill ? c : "none"} />
    </View>
  );
}

/** Back/next chevrons that follow the reading direction. */
export function DirChevron({
  dir,
  ...p
}: Omit<IconProps, "name" | "directional"> & { dir: "back" | "next" }) {
  return <Icon {...p} name={dir === "back" ? "ChevronLeft" : "ChevronRight"} directional />;
}
