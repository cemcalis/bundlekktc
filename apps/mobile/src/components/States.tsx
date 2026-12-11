import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useIsOnline } from "@/data/network";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Icon } from "./Icon";
import type { IconName } from "./icons";

/** 92 pt illustration: brandSoft disc, island dome over a wave line and a sun dot (never the logo). */
export function Illustration({ kind }: { kind: "empty" | "error" | "offline" }) {
  const { colors } = useTheme();
  const glyph: IconName = kind === "error" ? "TriangleAlert" : kind === "offline" ? "WifiOff" : "Newspaper";
  return (
    <View style={styles.ill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={92} height={92} viewBox="0 0 92 92">
        <Circle cx={46} cy={46} r={46} fill={colors.brandSoft} />
        <Path
          d="M14 62 Q 24 55 34 62 T 54 62 T 78 62"
          stroke={colors.brand}
          strokeOpacity={0.35}
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
        />
        <Path
          d="M22 70 Q 32 64 42 70 T 62 70 T 74 70"
          stroke={colors.brand}
          strokeOpacity={0.2}
          strokeWidth={2.5}
          fill="none"
          strokeLinecap="round"
        />
        <Circle cx={68} cy={24} r={5} fill={colors.accent} />
      </Svg>
      <View style={styles.glyph}>
        <Icon
          name={glyph}
          size={36}
          color={kind === "error" ? "warning" : "brandSoftText"}
          strokeWidth={1.6}
        />
      </View>
    </View>
  );
}

interface StateProps {
  title?: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}

function StateBase({
  kind,
  title,
  body,
  actionLabel,
  onAction,
}: StateProps & { kind: "empty" | "error" | "offline" }) {
  return (
    <View style={styles.state} accessibilityRole="summary">
      <Illustration kind={kind} />
      <AppText variant="h3" style={styles.center} accessibilityRole="header">
        {title}
      </AppText>
      {body ? (
        <AppText variant="body" color="text2" style={styles.center}>
          {body}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} icon={kind === "empty" ? undefined : "RefreshCw"} />
      ) : null}
    </View>
  );
}

/** Empty / error / offline full-area states: illustration, Fraunces title, one line, one primary action. */
export function EmptyState(p: StateProps) {
  const { t } = useI18n();
  return (
    <StateBase
      kind="empty"
      {...p}
      title={p.title ?? t("a.state.emptyTitle")}
      body={p.body ?? t("a.state.emptyBody")}
    />
  );
}
export function ErrorState(p: StateProps) {
  const { t } = useI18n();
  return (
    <StateBase
      kind="error"
      {...p}
      title={p.title ?? t("a.state.errorTitle")}
      body={p.body ?? t("a.state.errorBody")}
      actionLabel={p.actionLabel ?? t("action.retry")}
    />
  );
}
export function OfflineState(p: StateProps) {
  const { t } = useI18n();
  return (
    <StateBase
      kind="offline"
      {...p}
      title={p.title ?? t("a.state.offlineTitle")}
      body={p.body ?? t("a.state.offlineBody")}
      actionLabel={p.actionLabel ?? t("action.retry")}
    />
  );
}

export type BannerTone = "offline" | "error" | "success" | "info" | "stale";

/** Inline banner (offline = warningSoft, error = breakingSoft, success, info). */
export function Banner({
  tone,
  message,
  action,
}: {
  tone: BannerTone;
  message: string;
  action?: { label: string; onPress: () => void };
}) {
  const { colors, radii } = useTheme();
  const map: Record<BannerTone, { bg: keyof typeof colors; fg: keyof typeof colors; icon: IconName }> = {
    offline: { bg: "warningSoft", fg: "warning", icon: "WifiOff" },
    stale: { bg: "warningSoft", fg: "warning", icon: "Clock" },
    error: { bg: "breakingSoft", fg: "breaking", icon: "TriangleAlert" },
    success: { bg: "successSoft", fg: "success", icon: "Check" },
    info: { bg: "infoSoft", fg: "info", icon: "Info" },
  };
  const m = map[tone];
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { backgroundColor: colors[m.bg], borderRadius: radii.md }]}
    >
      <Icon name={m.icon} size={18} color={m.fg} />
      <AppText variant="bodySm" color="text1" style={styles.bannerText}>
        {message}
      </AppText>
      {action ? (
        <AppText
          variant="label"
          color={m.fg}
          onPress={action.onPress}
          accessibilityRole="button"
          style={styles.bannerAction}
        >
          {action.label}
        </AppText>
      ) : null}
    </View>
  );
}

/** Shown while the device is offline. Cached content stays visible below it. */
export function OfflineBanner({ lastUpdated }: { lastUpdated?: string | null }) {
  const online = useIsOnline();
  const { t, relative } = useI18n();
  if (online) return null;
  return (
    <Banner
      tone="offline"
      message={t("state.offline", { time: lastUpdated ? relative(lastUpdated) : "-" })}
    />
  );
}

/** "Kayıtlı sürüm gösteriliyor. Son güncelleme: ..." derived from the snapshot's fetchedAt. */
export function StaleBanner({ fetchedAt, onRefresh }: { fetchedAt: string | null; onRefresh?: () => void }) {
  const { t, relative } = useI18n();
  return (
    <Banner
      tone="stale"
      message={t("a.state.servingSaved", { time: fetchedAt ? relative(fetchedAt) : "-" })}
      action={onRefresh ? { label: t("action.retry"), onPress: onRefresh } : undefined}
    />
  );
}

const styles = StyleSheet.create({
  state: { alignItems: "center", gap: 12, paddingHorizontal: 32, paddingVertical: 48 },
  center: { textAlign: "center" },
  ill: { width: 92, height: 92, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  glyph: {
    position: "absolute",
    top: 0,
    bottom: 0,
    start: 0,
    end: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 6,
  },
  banner: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 12 },
  bannerText: { flex: 1 },
  bannerAction: { paddingVertical: 8, paddingHorizontal: 6 },
});
