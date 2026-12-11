import type { KeyPoint } from "@ada/shared";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { PressableScale } from "./Pressable";

export interface Evidence {
  sourceName: string;
  title: string;
  excerpt?: string | null;
}

export interface KeyPointsProps {
  points: readonly KeyPoint[];
  /** Resolve an article shortId (KeyPoint.evidence) to what the evidence drawer shows. */
  resolveEvidence?: (shortId: string) => Evidence | undefined;
  /** Tap an evidence row (open that article page). */
  onOpenEvidence?: (shortId: string) => void;
}

function Point({
  point,
  resolveEvidence,
  onOpenEvidence,
}: {
  point: KeyPoint;
  resolveEvidence?: KeyPointsProps["resolveEvidence"];
  onOpenEvidence?: KeyPointsProps["onOpenEvidence"];
}) {
  const { colors, radii, reducedMotion } = useTheme();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const items = point.evidence.map((id) => ({ id, ev: resolveEvidence?.(id) }));
  const names = [...new Set(items.map((i) => i.ev?.sourceName).filter((n): n is string => !!n))];
  return (
    <Animated.View layout={reducedMotion ? undefined : LinearTransition.duration(180)} style={styles.point}>
      <View style={styles.row}>
        <View style={[styles.dot, { backgroundColor: colors.accent }]} />
        <AppText variant="body" style={styles.text}>
          {point.text}
        </AppText>
      </View>
      <PressableScale
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={open ? t("a.ai.hideEvidence") : t("a.ai.showEvidence")}
        haptic="tap"
        onPress={() => setOpen((v) => !v)}
        style={styles.disclosure}
      >
        <AppText variant="labelSm" color="brand" style={styles.disclosureText}>
          {names.length > 0 ? t("a.ai.evidence", { source: names.join(", ") }) : t("a.ai.showEvidence")}
        </AppText>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Icon name="ChevronDown" size={16} color="brand" />
        </View>
      </PressableScale>
      {open ? (
        <Animated.View
          entering={reducedMotion ? undefined : FadeIn.duration(160)}
          exiting={reducedMotion ? undefined : FadeOut.duration(120)}
          style={[styles.drawer, { backgroundColor: colors.bgSunken, borderRadius: radii.md }]}
        >
          {items.map(({ id, ev }) => (
            <PressableScale
              key={id}
              accessibilityRole="link"
              accessibilityLabel={ev ? `${ev.sourceName}. ${ev.title}` : id}
              onPress={() => onOpenEvidence?.(id)}
              style={styles.ev}
            >
              <AppText variant="labelSm" color="text2">
                {ev?.sourceName ?? id}
              </AppText>
              {ev ? (
                <AppText variant="bodySm" color="text1" numberOfLines={3}>
                  {ev.title}
                </AppText>
              ) : null}
              {ev?.excerpt ? (
                <AppText variant="caption" color="text3" numberOfLines={3}>
                  {ev.excerpt}
                </AppText>
              ) : null}
            </PressableScale>
          ))}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

/** AI key points (max 5), each with an evidence drawer showing the source titles it rests on. */
export function KeyPoints({ points, resolveEvidence, onOpenEvidence }: KeyPointsProps) {
  const { t } = useI18n();
  if (points.length === 0) return null;
  return (
    <View accessibilityLabel={t("a.ai.keyPointsA11y", { count: points.length })} style={styles.list}>
      {points.map((p, i) => (
        <Point
          key={`${i}-${p.text}`}
          point={p}
          resolveEvidence={resolveEvidence}
          onOpenEvidence={onOpenEvidence}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 16 },
  point: { gap: 4 },
  row: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
  text: { flex: 1 },
  disclosure: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    marginStart: 20,
    minHeight: 32,
    maxWidth: "100%", // a long source list wraps instead of pushing the chevron off screen
  },
  disclosureText: { flexShrink: 1 },
  drawer: { marginStart: 20, padding: 12, gap: 12 },
  ev: { gap: 2 },
});
