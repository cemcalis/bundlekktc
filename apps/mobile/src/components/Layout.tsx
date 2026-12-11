import type { TypeRole } from "@ada/tokens";
import { type ReactNode, useId } from "react";
import { ScrollView, StyleSheet, View, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useI18n } from "@/i18n";
import { useLayoutClass, useTheme } from "@/theme";
import { AppText } from "./AppText";
import { useTabClearance } from "./chrome";
import { BlurSource, GlassSurface } from "./Glass";
import { GlassHeader, useScrollY } from "./GlassHeader";
import { DirChevron } from "./Icon";
import { PressableScale } from "./Pressable";

/** Page gutter: 16 on phones, 24 on tablets (DESIGN section 5). */
export function useGutter(): number {
  const { layout } = useTheme();
  const { isTablet } = useLayoutClass();
  return isTablet ? layout.gutter.tablet : layout.gutter.mobile;
}

/** Centres content and caps its width (tablet/web) so lines stay readable. */
export function ContentColumn({
  children,
  max,
  style,
}: {
  children: ReactNode;
  max?: number;
  style?: ViewStyle;
}) {
  const { layout } = useTheme();
  return (
    <View style={[{ width: "100%", maxWidth: max ?? layout.contentMax, alignSelf: "center" }, style]}>
      {children}
    </View>
  );
}

export interface ScreenProps {
  children: ReactNode;
  /** Scrolls the content; use `false` when the screen owns a FlashList. */
  scroll?: boolean;
  /** Apply the top safe-area inset (tab roots true; stack screens with a native header false). */
  topInset?: boolean;
  /** Space reserved below content for tab bar / mini-player (default 0: tab bar is not overlaid). */
  bottomInset?: number;
  contentStyle?: ViewStyle;
  /**
   * Opt into the condensing glass header: content scrolls under the status bar and, as the large title
   * leaves, a glass bar with this title fades in (scroll mode only).
   */
  glassTitle?: string;
  refreshControl?: React.ReactElement<import("react-native").RefreshControlProps>;
  /** Let a backdrop behind the screen (Aura) show through. */
  transparent?: boolean;
}

/** Screen shell: token background, safe-area top, optional scrolling, gutter padding. */
export function Screen({
  children,
  scroll = true,
  topInset = true,
  bottomInset = 0,
  contentStyle,
  glassTitle,
  refreshControl,
  transparent,
}: ScreenProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  const clearance = useTabClearance();
  const { y: scrollY, onScroll } = useScrollY();
  const blurName = `screen-${useId()}`;
  const glass = glassTitle !== undefined && scroll && topInset;
  const pad: ViewStyle = { paddingTop: topInset && !glass ? insets.top : 0, paddingBottom: bottomInset };
  if (glass) {
    return (
      <View style={[styles.flex, { backgroundColor: transparent ? "transparent" : colors.bg }, pad]}>
        <BlurSource name={blurName}>
          <Animated.ScrollView
            onScroll={onScroll}
            scrollEventThrottle={16}
            contentInsetAdjustmentBehavior="never"
            refreshControl={refreshControl}
            contentContainerStyle={[
              { paddingTop: insets.top, paddingHorizontal: gutter, paddingBottom: 32 + clearance, gap: 24 },
              contentStyle,
            ]}
            showsVerticalScrollIndicator={false}
          >
            {children}
          </Animated.ScrollView>
        </BlurSource>
        <GlassHeader scrollY={scrollY} title={glassTitle} blurName={blurName} />
      </View>
    );
  }
  if (!scroll)
    return (
      <View style={[styles.flex, { backgroundColor: transparent ? "transparent" : colors.bg }, pad]}>
        {children}
      </View>
    );
  return (
    <View style={[styles.flex, { backgroundColor: transparent ? "transparent" : colors.bg }, pad]}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        refreshControl={refreshControl}
        contentContainerStyle={[
          { paddingHorizontal: gutter, paddingBottom: 32 + clearance, gap: 24 },
          contentStyle,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function ScreenHeader({
  title,
  subtitle,
  trailing,
  variant = "h1",
}: {
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  variant?: Extract<TypeRole, "display" | "h1" | "h2">;
}) {
  // The enclosing Screen already applies the gutter: padding it again indented titles past the cards.
  return (
    <View style={styles.header}>
      <View style={styles.flex}>
        <AppText variant={variant} accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="bodySm" color="text3">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

export function SectionHeader({
  title,
  actionLabel,
  onAction,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.section}>
      <AppText variant="h2" accessibilityRole="header" style={styles.flex}>
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          onPress={onAction}
          style={styles.sectionAction}
        >
          <AppText variant="label" color="brand">
            {actionLabel}
          </AppText>
        </PressableScale>
      ) : null}
    </View>
  );
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />;
}

const styles = StyleSheet.create({
  backGlass: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 8, paddingBottom: 12 },
  section: { flexDirection: "row", alignItems: "center", gap: 8 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 4, paddingBottom: 6 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  sectionAction: { minHeight: 44, justifyContent: "center", paddingStart: 8 },
});

/** Top bar for stack screens (story, article, service): back chevron + title. */
export function ScreenTopBar({
  title,
  onBack,
  trailing,
}: {
  title?: string;
  onBack: () => void;
  trailing?: ReactNode;
}) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 4, paddingHorizontal: gutter - 2 }]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t("a.common.back")}
        onPress={onBack}
        style={styles.back}
      >
        <GlassSurface
          tier="icon"
          radius={20}
          interactive
          style={[styles.backGlass, { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border }]}
        >
          <DirChevron dir="back" size={22} />
        </GlassSurface>
      </PressableScale>
      <AppText variant="label" numberOfLines={1} style={styles.flex} accessibilityRole="header">
        {title ?? ""}
      </AppText>
      {trailing}
    </View>
  );
}
