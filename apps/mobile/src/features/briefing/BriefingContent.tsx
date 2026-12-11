import { DISTRICTS, placeName } from "@ada/shared";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  AiLabel,
  AppText,
  Chip,
  DirChevron,
  EmptyState,
  ErrorState,
  PressableScale,
  SkeletonList,
} from "@/components";
import { formatRelative } from "@/lib/format";
import { useTheme } from "@/theme";
import { chapterAt } from "./machine";
import { useBriefingPlayer } from "./player";
import { useBT } from "./strings";
import type { Briefing, BriefingItem } from "./types";

/** Story ref used by /story/[ref]: the last path segment of the web path. */
export const refOfItem = (i: BriefingItem): string => i.path.split("/").filter(Boolean).at(-1) ?? i.shortId;

const TOWNS = DISTRICTS.filter((d) => d.kind === "district");

/** Area filter: "Tüm KKTC" plus the six districts. Hidden in Kolay mod (fewer decisions). */
export function ScopeChips({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (d: string | null) => void;
}) {
  const t = useBT();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
      accessibilityRole="radiogroup"
      accessibilityLabel={t("briefing.scope")}
    >
      <Chip label={t("briefing.scopeAll")} selected={value === null} onPress={() => onChange(null)} />
      {TOWNS.map((d) => (
        <Chip
          key={d.id}
          label={placeName(t.locale, d)}
          selected={value === d.id}
          onPress={() => onChange(d.id)}
        />
      ))}
    </ScrollView>
  );
}

function SourcePill({ name }: { name: string }) {
  const { colors, radii } = useTheme();
  return (
    <View style={[styles.src, { backgroundColor: colors.bgSunken, borderRadius: radii.pill }]}>
      <View style={[styles.dot, { backgroundColor: colors.brandSoft }]}>
        <AppText variant="caption" color="brandSoftText" style={styles.dotText}>
          {name.trim().slice(0, 1).toLocaleUpperCase("tr-TR")}
        </AppText>
      </View>
      <AppText variant="labelSm" color="text2" numberOfLines={1} style={styles.srcName}>
        {name}
      </AppText>
    </View>
  );
}

function Row({
  item,
  active,
  onOpen,
}: {
  item: BriefingItem;
  active: boolean;
  onOpen: (i: BriefingItem) => void;
}) {
  const t = useBT();
  const { colors, radii, isSenior } = useTheme();
  const shown = item.sources.slice(0, 1);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${item.headline}. ${item.summary}. ${item.sources.map((s) => s.name).join(", ")}. ${t("briefing.openStory")}`}
      accessibilityState={{ selected: active }}
      onPress={() => onOpen(item)}
      style={[
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: active ? colors.brand : colors.border,
          borderWidth: active ? 2 : StyleSheet.hairlineWidth,
          borderRadius: radii.lg,
        },
      ]}
    >
      <View style={[styles.rank, { backgroundColor: active ? colors.brand : colors.bgSunken }]}>
        <AppText variant="label" color={active ? "brandContrast" : "text2"} style={styles.rankText}>
          {String(item.rank)}
        </AppText>
      </View>
      <View style={styles.main}>
        <AppText variant="cardTitle" accessibilityRole="header">
          {item.headline}
        </AppText>
        <AppText variant={isSenior ? "bodyLg" : "body"} color="text2">
          {item.summary}
        </AppText>
        <View style={styles.meta}>
          {shown.map((s) => (
            <SourcePill key={s.name} name={s.name} />
          ))}
          {item.sourceCount > shown.length ? (
            <AppText variant="caption" color="text3">
              {t("briefing.sourcesMore", { count: item.sourceCount - shown.length })}
            </AppText>
          ) : null}
          <View style={styles.grow} />
          <AppText variant="caption" color="text3">
            {formatRelative(item.publishedAt, t.locale, t.intl)}
          </AppText>
          <DirChevron dir="next" size={16} color="text3" />
        </View>
        {item.summaryKind === "excerpt" ? (
          <AppText variant="caption" color="text3">
            {t("briefing.fromSource")}
          </AppText>
        ) : null}
      </View>
    </PressableScale>
  );
}

export interface ContentProps {
  briefing: Briefing | null | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onOpen: (i: BriefingItem) => void;
  scope: string | null;
  onScope: (d: string | null) => void;
  senior: boolean;
}

/** Header + ranked story list (shared by the sheet and the /gunun-ozeti screen). */
export function BriefingContent({
  briefing,
  loading,
  error,
  onRetry,
  onOpen,
  scope,
  onScope,
  senior,
}: ContentProps) {
  const t = useBT();
  const p = useBriefingPlayer();
  const active = briefing && p.track && p.status !== "idle" ? chapterAt(p.track, p.index) : -1;
  return (
    <View style={styles.body}>
      {senior ? null : <ScopeChips value={scope} onChange={onScope} />}
      {loading ? (
        <SkeletonList count={3} />
      ) : error && !briefing ? (
        <ErrorState onAction={onRetry} />
      ) : !briefing ? (
        <EmptyState title={t("briefing.unavailable")} body={t("briefing.unavailableHint")} />
      ) : (
        <>
          <View style={styles.head}>
            <AiLabel label={briefing.aiLabel} />
            <AppText variant="caption" color="text2">
              {t("briefing.storyCount", {
                count: briefing.items.length,
                minutes: Math.max(1, Math.round(briefing.estimatedSeconds / 60)),
              })}
            </AppText>
          </View>
          {briefing.items.map((it, i) => (
            <Row key={it.shortId} item={it} active={i === active} onOpen={onOpen} />
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12 },
  chips: { gap: 8, paddingEnd: 8 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  row: { flexDirection: "row", gap: 12, padding: 14, alignItems: "flex-start" },
  rank: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  rankText: { fontVariant: ["tabular-nums"] },
  main: { flex: 1, gap: 6 },
  meta: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  grow: { flex: 1 },
  src: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 3,
    paddingEnd: 10,
    paddingStart: 3,
    maxWidth: 180,
  },
  dot: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  dotText: { fontSize: 11, lineHeight: 14 },
  srcName: { flexShrink: 1 },
});
