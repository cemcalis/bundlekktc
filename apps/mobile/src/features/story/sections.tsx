import type { StoryDetail } from "@ada/shared";
import { useState } from "react";
import { StyleSheet, type TextStyle, View } from "react-native";
import {
  AiLabel,
  AppText,
  Button,
  Chip,
  Divider,
  Icon,
  PressableScale,
  Segmented,
  SourceBadge,
} from "@/components";
import { openOutbound } from "@/features/common/outbound";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

export function H({ children }: { children: string }) {
  return (
    <AppText variant="h3" accessibilityRole="header">
      {children}
    </AppText>
  );
}

/** Own-words AI summary lead with label + explainer; falls back to the teaser with an honest note. */
export function SummaryBlock({
  summary,
  teaser,
  sourceCount,
  onReport,
  bodyStyle,
}: {
  summary: StoryDetail["summary"];
  teaser: string;
  sourceCount?: number;
  onReport: () => void;
  /** Reader text size/leading chosen with "Yazı boyutu". */
  bodyStyle?: TextStyle;
}) {
  const t = useT();
  const { colors, radii } = useTheme();
  if (summary.state === "ok" && summary.text) {
    return (
      <View style={[styles.lead, { backgroundColor: colors.brandSoft, borderRadius: radii.lg }]}>
        <AiLabel label={summary.label} sourceCount={sourceCount} />
        <AppText variant="lead" color="brandSoftText" style={bodyStyle} accessibilityLanguage="tr">
          {summary.text}
        </AppText>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t("action.wrong")}
          onPress={onReport}
          style={styles.wrong}
        >
          <Icon name="Flag" size={14} color="brandSoftText" />
          <AppText variant="labelSm" color="brandSoftText">
            {t("action.wrong")}
          </AppText>
        </PressableScale>
      </View>
    );
  }
  return (
    <View style={styles.gap8}>
      {teaser ? (
        <AppText variant="lead" color="text1" style={bodyStyle} accessibilityLanguage="tr">
          {teaser}
        </AppText>
      ) : null}
      {summary.state !== "extractive" ? (
        <AppText variant="bodySm" color="text3">
          {t("story.summaryThin")}
        </AppText>
      ) : null}
    </View>
  );
}

export function Timeline({
  entries,
  updatedAt,
  onOpen,
}: {
  entries: StoryDetail["timeline"];
  updatedAt: string;
  onOpen: (path: string) => void;
}) {
  const t = useT();
  const { colors } = useTheme();
  const [all, setAll] = useState(false);
  if (entries.length < 2) return null;
  const sorted = [...entries].sort((a, b) => b.at.localeCompare(a.at));
  const shown = all ? sorted : sorted.slice(0, 3);
  return (
    <View style={styles.gap8}>
      <H>{t("story.timelineTitle")}</H>
      <View>
        {shown.map((e, i) => (
          <PressableScale
            key={e.articleShortId}
            accessibilityRole="link"
            accessibilityLabel={`${t.clock(e.at)}. ${e.headline}. ${e.sourceName}`}
            onPress={() => onOpen(e.path)}
            style={styles.tlRow}
          >
            <View style={styles.rail}>
              <View
                style={[
                  styles.node,
                  {
                    backgroundColor: i === 0 ? colors.brand : colors.surface,
                    borderColor: i === 0 ? colors.brand : colors.borderStrong,
                  },
                ]}
              />
              {i < shown.length - 1 ? (
                <View style={[styles.line, { backgroundColor: colors.border }]} />
              ) : null}
            </View>
            <View style={styles.tlText}>
              <AppText variant="labelSm" color="text3">
                {i === 0 ? t("story.timelineUpdated", { time: t.relative(updatedAt) }) : t.relative(e.at)}
              </AppText>
              <AppText variant="cardCompact" numberOfLines={3}>
                {e.headline}
              </AppText>
              <AppText variant="caption" color="text3">
                {e.sourceName}
              </AppText>
            </View>
          </PressableScale>
        ))}
      </View>
      {sorted.length > 3 ? (
        <Button variant="ghost" label={all ? t("f.less") : t("f.more")} onPress={() => setAll((v) => !v)} />
      ) : null}
    </View>
  );
}

export function HeadlineComparison({ d }: { d: StoryDetail }) {
  const t = useT();
  const { colors, radii } = useTheme();
  const [mode, setMode] = useState<"neutral" | "publisher">("publisher");
  const rows = d.headlineComparison.length > 0 ? d.headlineComparison : [];
  if (rows.length < 2) return null;
  return (
    <View style={styles.gap8}>
      <H>{t("story.compareTitle")}</H>
      <Segmented
        items={[
          { key: "publisher", label: t("story.comparePublishers") },
          { key: "neutral", label: t("story.compareNeutral") },
        ]}
        value={mode}
        onChange={setMode}
        accessibilityLabel={t("story.compareTitle")}
      />
      <View
        style={[
          styles.cmp,
          { borderColor: colors.border, borderRadius: radii.md, backgroundColor: colors.surface },
        ]}
      >
        {rows.map((r, i) => {
          const first = d.firstReporter?.id === r.source.id;
          return (
            <View key={`${r.source.id}-${r.path}`}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.cmpRow}>
                <View style={styles.cmpHead}>
                  <SourceBadge source={r.source} />
                  {first ? (
                    <AppText variant="overline" color="success">
                      {t("story.firstTag")}
                    </AppText>
                  ) : null}
                </View>
                <AppText variant="cardCompact">{mode === "neutral" ? d.headline.text : r.headline}</AppText>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function SourcesList({
  d,
  onOpenArticle,
  surface,
}: {
  d: StoryDetail;
  onOpenArticle: (s: StoryDetail["sources"][number]) => void;
  surface: string;
}) {
  const t = useT();
  const { colors, radii } = useTheme();
  const [all, setAll] = useState(false);
  const rows = all ? d.sources : d.sources.slice(0, 4);
  return (
    <View style={styles.gap8}>
      <H>{`${t("story.sourcesTitle")} (${d.sources.length})`}</H>
      {rows.map((s) => (
        <View
          key={s.article.shortId}
          style={[
            styles.src,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md },
          ]}
        >
          <View style={styles.srcHead}>
            <SourceBadge source={s.source} size={32} />
            {s.isFirst ? (
              <View style={[styles.tag, { backgroundColor: colors.successSoft, borderRadius: radii.xs }]}>
                <AppText variant="overline" color="success">
                  {t("story.firstTag")}
                </AppText>
              </View>
            ) : null}
            <AppText variant="caption" color="text3" style={styles.srcTime}>
              {t.relative(s.article.publishedAt)}
            </AppText>
          </View>
          <AppText variant="cardCompact">{s.article.headline.text}</AppText>
          <View style={styles.srcActions}>
            <Button variant="secondary" label={t("story.openArticle")} onPress={() => onOpenArticle(s)} />
            <Button
              variant="ghost"
              label={t("action.goToSite")}
              iconEnd="ExternalLink"
              accessibilityLabel={t("story.moreAt", { domain: s.outbound.domain })}
              onPress={() => void openOutbound(s.outbound, surface, s.article.shortId)}
            />
          </View>
        </View>
      ))}
      {d.sources.length > 4 ? (
        <Button variant="ghost" label={all ? t("f.less") : t("f.more")} onPress={() => setAll((v) => !v)} />
      ) : null}
    </View>
  );
}

export function TopicChips({
  topics,
  onPress,
}: {
  topics: StoryDetail["topics"];
  onPress: (slug: string) => void;
}) {
  if (topics.length === 0) return null;
  return (
    <View style={styles.chips}>
      {topics.slice(0, 6).map((tp) => (
        <Chip key={tp.slug} label={tp.name} onPress={() => onPress(tp.slug)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  lead: { padding: 16, gap: 10 },
  wrong: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start" },
  gap8: { gap: 10 },
  tlRow: { flexDirection: "row", gap: 12, minHeight: 56 },
  rail: { width: 14, alignItems: "center" },
  node: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, marginTop: 4 },
  line: { width: 2, flex: 1, marginVertical: 2 },
  tlText: { flex: 1, gap: 2, paddingBottom: 14 },
  cmp: { borderWidth: 1, overflow: "hidden" },
  cmpRow: { padding: 12, gap: 6 },
  cmpHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  src: { borderWidth: 1, padding: 12, gap: 10 },
  srcHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  srcTime: { marginStart: "auto" },
  srcActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: { paddingHorizontal: 6, paddingVertical: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
