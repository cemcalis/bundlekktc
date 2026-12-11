import { palette } from "@ada/tokens";
import { createContext, type ReactNode, useContext } from "react";
import { StyleSheet, View } from "react-native";
import { useI18n } from "@/i18n";
import { isStale as isOld } from "@/lib/format";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { GlassSurface } from "./Glass";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { PressableScale } from "./Pressable";

const GlassWidgets = createContext(false);
/** Makes every `WidgetShell` below render as glass (Rehber screens on an Aura backdrop). */
export const WidgetGlassProvider = ({ children }: { children: ReactNode }) => (
  <GlassWidgets.Provider value={true}>{children}</GlassWidgets.Provider>
);

export interface WidgetShellProps {
  title: string;
  icon: IconName;
  children: ReactNode;
  /** Data source line ("Kıb-Tek", "TCMB"…). */
  source?: string;
  /** ISO time of the last successful check; shown as "Son kontrol hh:mm". */
  checkedAt?: string | null;
  /** Force stale styling; otherwise derived from `checkedAt` + `ttlMs`. */
  stale?: boolean;
  ttlMs?: number;
  onPress?: () => void;
  /** Skeleton/loading content swaps the body only; header stays. */
  trailing?: ReactNode;
  /** Glass card (Rehber on an Aura backdrop). Default is the flat bordered card used on plain backgrounds. */
  glass?: boolean;
}

/**
 * Shell for every Rehber widget (weather, FX, prayer, pharmacy, holiday…). Always shows provenance
 * ("source · Son kontrol hh:mm"); stale data dims to 62 percent with an "Eski veri" badge (DESIGN section 9).
 */
export function WidgetShell({
  title,
  icon,
  children,
  source,
  checkedAt,
  stale,
  ttlMs = 30 * 60_000,
  onPress,
  trailing,
  glass: glassProp,
}: WidgetShellProps) {
  const inGlass = useContext(GlassWidgets);
  const glass = glassProp ?? inGlass;
  const { colors, radii, shadow, isDark } = useTheme();
  const { t, clock } = useI18n();
  const old = stale ?? (checkedAt ? isOld(checkedAt, ttlMs) : false);
  const inner = (
    <>
      <View style={styles.head}>
        <View style={[styles.iconWrap, { backgroundColor: colors.brandSoft, borderRadius: radii.sm }]}>
          <Icon name={icon} size={18} color="brandSoftText" />
        </View>
        <AppText variant="label" style={styles.flex} numberOfLines={1}>
          {title}
        </AppText>
        {old ? (
          <View style={[styles.badge, { backgroundColor: colors.warningSoft, borderRadius: radii.pill }]}>
            <Icon name="TriangleAlert" size={12} color="warning" />
            <AppText variant="caption" color="warning">
              {t("a.state.stale")}
            </AppText>
          </View>
        ) : null}
        {trailing}
      </View>
      <View style={{ opacity: old ? 0.62 : 1 }}>{children}</View>
      {source || checkedAt ? (
        <AppText variant="caption" color="text3">
          {[source, checkedAt ? t("a.state.lastCheck", { time: clock(checkedAt) }) : null]
            .filter(Boolean)
            .join(" · ")}
        </AppText>
      ) : null}
    </>
  );
  const body = glass ? (
    <GlassSurface material="lite" interactive={false} radius={radii.lg} style={styles.glassCard}>
      {inner}
    </GlassSurface>
  ) : (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderRadius: radii.md,
          ...(isDark ? null : shadow(1)),
        },
      ]}
    >
      {inner}
    </View>
  );
  if (!onPress) return body;
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={title} onPress={onPress}>
      {body}
    </PressableScale>
  );
}

/** Big tabular number (prices, temperature). Manrope tabular figures: never Fraunces for columns. */
export function Figure({
  children,
  large,
  color = "text1",
}: {
  children: ReactNode;
  large?: boolean;
  color?: string;
}) {
  return (
    <AppText variant={large ? "numberLg" : "number"} color={color}>
      {children}
    </AppText>
  );
}

/** Price/temperature change chip: up = success, down = terracotta (never red; red is reserved). */
export function DeltaChip({ value, label }: { value: number; label: string }) {
  const { colors, radii, scheme } = useTheme();
  const up = value >= 0;
  const down = scheme === "dark" ? palette.terracotta[400] : palette.terracotta[600]; // terracotta, never red (DESIGN section 9)
  const fg = up ? colors.success : down;
  return (
    <View
      style={[styles.delta, { borderColor: fg, borderRadius: radii.pill }]}
      accessible
      accessibilityLabel={label}
    >
      <Icon name={up ? "ArrowUpRight" : "ArrowDownRight"} size={14} color={fg} />
      <AppText variant="labelSm" color={fg}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: 16, gap: 12, borderWidth: 1 },
  glassCard: { padding: 16, gap: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  iconWrap: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 3, paddingHorizontal: 8 },
  delta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
});
