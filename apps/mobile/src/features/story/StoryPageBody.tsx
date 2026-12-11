import type { StoryDetail } from "@ada/shared";
import { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { type SharedValue, useAnimatedReaction } from "react-native-reanimated";
import {
  AdaImage,
  AppText,
  Banner,
  BlurSource,
  Button,
  ContentColumn,
  EmptyState,
  ErrorState,
  Headline,
  Icon,
  KeyPoints,
  ParallaxHero,
  ShimmerProvider,
  Skeleton,
  SourceBadge,
  StoryCard,
  useGutter,
  useScrollY,
} from "@/components";
import { isGone, useRecordHistory, useStory } from "@/data";
import { useBookmarks } from "@/features/common/bookmark";
import { useNav } from "@/features/common/nav";
import { openOutbound } from "@/features/common/outbound";
import { ReadAloudButton } from "@/features/settings/ReadAloud";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";
import { READER_LEADING, READER_SIZES } from "../reader/prefs-core";
import { ACTION_BAR_CLEARANCE } from "./ActionBar";
import { LikeRow } from "./EngageBlocks";
import { H, HeadlineComparison, SourcesList, SummaryBlock, Timeline, TopicChips } from "./sections";
import { openPath } from "./story-nav";
import { useStoryTypography } from "./typography-store";

export interface StoryPageBodyProps {
  storyRef: string;
  index: number;
  /** True for the visible page; preloaded neighbours must not count as read or start speech. */
  active: boolean;
  /** Index of the page the pager shows; this page mirrors its scroll offset to the chrome only while active. */
  activeIndex: SharedValue<number>;
  activeY: SharedValue<number>;
  /** The page opened from a card owns the card-to-story photo morph. */
  morphOrigin: boolean;
  heroH: number;
  onReport: () => void;
}

/**
 * One story of the pager: hero, headline, AI summary, evidence, sources, timeline. Pure content: the action
 * bar, header, sheets and prev/next live in the persistent chrome so they never move while paging.
 */
export function StoryPageBody({
  storyRef,
  index,
  active,
  activeIndex,
  activeY,
  morphOrigin,
  heroH,
  onReport,
}: StoryPageBodyProps) {
  const t = useT();
  const { colors } = useTheme();
  const gutter = useGutter();
  const nav = useNav();
  const story = useStory(storyRef);
  const record = useRecordHistory();
  const bookmarks = useBookmarks();
  const { y, onScroll } = useScrollY();
  const { prefs } = useStoryTypography();
  const d = story.data;

  // Mirror this page's offset to the chrome (condensing header) while it is the visible page.
  useAnimatedReaction(
    () => (activeIndex.value === index ? y.value : null),
    (v, prev) => {
      if (v !== null && v !== prev) activeY.value = v;
    },
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: record once per story, only when it is the visible page
  useEffect(() => {
    if (d && active) void record("story", d.shortId, d.headline.text);
  }, [d?.shortId, active]);

  const evidence = useMemo(
    () => (id: string) => {
      const hit = d?.sources.find((s) => s.article.shortId === id);
      return hit
        ? {
            sourceName: hit.source.name,
            title: hit.article.headline.text,
            excerpt: hit.article.excerpt || null,
          }
        : undefined;
    },
    [d],
  );
  const lead = d?.sources.find((s) => s.isFirst) ?? d?.sources[0];
  const size = READER_SIZES[prefs.size] ?? 18;
  const bodyStyle = {
    fontSize: size,
    lineHeight: Math.round(size * (READER_LEADING[prefs.leading] ?? 1.65)),
  };

  if (story.isLoading) {
    // Page-shaped placeholder (photo block, kicker, three headline lines, meta line, summary lines) so the real
    // page does not jump when it replaces it.
    return (
      <View style={[styles.flex, { backgroundColor: colors.bg }]} accessibilityLabel={t("a.common.loading")}>
        <ShimmerProvider>
          <Skeleton height={heroH} radius={0} />
          <View style={{ paddingHorizontal: gutter, paddingTop: 20, gap: 12 }}>
            <Skeleton width={96} height={14} />
            <Skeleton height={30} />
            <Skeleton height={30} />
            <Skeleton width="62%" height={30} />
            <Skeleton width="38%" height={14} style={{ marginTop: 4 }} />
            <Skeleton height={16} style={{ marginTop: 16 }} />
            <Skeleton height={16} />
            <Skeleton width="80%" height={16} />
          </View>
        </ShimmerProvider>
      </View>
    );
  }
  // No data and nothing running (error, or a paused first fetch while offline): never leave a blank page.
  if (story.isError || (!d && story.fetchStatus !== "fetching")) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.bg, paddingTop: heroH / 2 }]}>
        {isGone(story.error) ? (
          <EmptyState
            title={t("f.goneTitle")}
            body={t("f.goneBody")}
            actionLabel={t("f.goHome")}
            onAction={() => nav.router.replace("/")}
          />
        ) : (
          <ErrorState onAction={() => void story.refetch()} />
        )}
      </View>
    );
  }
  if (!d) return <View style={[styles.flex, { backgroundColor: colors.bg }]} />;

  return (
    <BlurSource name={`story-${index}`}>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ marginHorizontal: -gutter }}>
          <ParallaxHero scrollY={y} originId={morphOrigin ? d.shortId : undefined} height={heroH}>
            <AdaImage image={d.image} category={d.category} priority={morphOrigin ? "high" : "normal"} />
          </ParallaxHero>
        </View>
        <ContentColumn max={720}>
          <View style={styles.stack}>
            {d.image?.credit ? (
              <AppText variant="caption" color="text3" style={styles.credit}>
                {t("story.imageCredit", { credit: d.image.credit })}
              </AppText>
            ) : null}
            {d.flags.breaking ? (
              <View style={[styles.breaking, { backgroundColor: colors.breaking }]}>
                <Icon name="Zap" size={12} color="onBreaking" fill />
                <AppText variant="overline" color="onBreaking">
                  {t("feed.breakingTag")}
                </AppText>
              </View>
            ) : null}
            <Headline headline={d.headline} variant="h1" toggle />
            <View style={styles.meta}>
              {d.firstReporter ? <SourceBadge source={d.firstReporter} size={32} /> : null}
              <View style={styles.flex}>
                <AppText variant="labelSm" color="text2">
                  {d.firstReporter ? t("story.firstReportedBy") : ""}
                </AppText>
                <AppText variant="caption" color="text3">
                  {`${t.relative(d.firstPublishedAt)} · ${t("story.sourcesCount", { count: d.sourceCount })}`}
                </AppText>
              </View>
            </View>
            {d.electionNotice ? <Banner tone="info" message={d.electionNotice} /> : null}
            {d.correction ? (
              <Banner tone="stale" message={t("story.corrected", { note: d.correction.note })} />
            ) : null}
            <ContentLangNote />
            {/* Kolay mod: big "Dinle" button; reads our own headline, AI summary and key points only */}
            {active ? <ReadAloudButton text={spokenText(d)} /> : null}
            <SummaryBlock
              summary={d.summary}
              teaser={d.teaser}
              sourceCount={d.sourceCount}
              onReport={onReport}
              bodyStyle={bodyStyle}
            />
            {d.whyItMatters?.state === "ok" && d.whyItMatters.text ? <WhyBlock why={d.whyItMatters} /> : null}
            <KeyPoints
              points={d.keyPoints}
              resolveEvidence={evidence}
              onOpenEvidence={(id) => {
                const hit = d.sources.find((s) => s.article.shortId === id);
                if (hit) nav.article(hit.article);
              }}
            />
            {d.synthesis.length > 0 ? (
              <View style={styles.stack}>
                <H>{t("story.synthesisTitle")}</H>
                {d.synthesis.map((p, pi) => (
                  <AppText key={`${pi}-${p.slice(0, 40)}`} variant="bodyLg" color="text1" style={bodyStyle}>
                    {p}
                  </AppText>
                ))}
              </View>
            ) : null}
            {lead ? (
              <View style={styles.stack}>
                <Button
                  label={t("story.originalCta")}
                  iconEnd="ExternalLink"
                  block
                  onPress={() => void openOutbound(lead.outbound, "story", d.shortId)}
                />
                <AppText variant="caption" color="text3" style={styles.center}>
                  {t("story.moreAt", { domain: lead.outbound.domain })}
                </AppText>
                <Button
                  variant="secondary"
                  icon="Sparkles"
                  label={t("story.ask")}
                  block
                  onPress={() => nav.router.push("/ask")}
                />
              </View>
            ) : null}
            <Timeline entries={d.timeline} updatedAt={d.updatedAt} onOpen={(path) => openPath(nav, path)} />
            <SourcesList d={d} surface="story" onOpenArticle={(s) => nav.article(s.article)} />
            <HeadlineComparison d={d} />
            <TopicChips
              topics={d.topics}
              onPress={(slug) => nav.router.push({ pathname: "/topic/[slug]", params: { slug } })}
            />
            {d.related.length > 0 ? (
              <View style={styles.stack}>
                <H>{t("story.relatedTitle")}</H>
                {d.related.slice(0, 4).map((r) => (
                  <StoryCard
                    key={r.id}
                    story={r}
                    variant="compact"
                    onPress={nav.story}
                    onToggleBookmark={bookmarks.onToggle}
                    bookmarked={bookmarks.ids.has(r.shortId)}
                  />
                ))}
              </View>
            ) : null}
            <LikeRow subject="story" shortId={d.shortId} />
            <Button variant="ghost" icon="Flag" label={t("action.wrong")} onPress={onReport} />
          </View>
        </ContentColumn>
      </Animated.ScrollView>
    </BlurSource>
  );
}

/** Our own words only (headline, AI summary or teaser, key points): what "Dinle" reads. */
export function spokenText(d: StoryDetail): string {
  return [
    d.headline.text,
    d.summary.state === "ok" ? d.summary.text : d.teaser,
    ...d.keyPoints.map((k) => k.text),
  ]
    .filter((x): x is string => Boolean(x))
    .join(". ");
}

/** Story text is Turkish in every UI language: say so once, in the UI language, with a "Türkçe" tag. */
function ContentLangNote() {
  const t = useT();
  const { colors, radii } = useTheme();
  if (t.locale === "tr") return null;
  return (
    <View style={[styles.langNote, { backgroundColor: colors.bgSunken, borderRadius: radii.lg }]}>
      <AppText variant="labelSm" color="text1" accessibilityLanguage="tr">
        {t("story.contentTag")}
      </AppText>
      <AppText variant="caption" color="text2" style={styles.langNoteText}>
        {t("story.contentNote")}
      </AppText>
    </View>
  );
}

function WhyBlock({ why }: { why: NonNullable<StoryDetail["whyItMatters"]> }) {
  const t = useT();
  const { colors, radii } = useTheme();
  return (
    <View style={[styles.why, { backgroundColor: colors.accentSoft, borderRadius: radii.lg }]}>
      <AppText variant="label" color="accentText" accessibilityRole="header">
        {t("story.whyTitle")}
      </AppText>
      <AppText variant="body" color="text1">
        {why.text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  langNote: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 12 },
  langNoteText: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingBottom: ACTION_BAR_CLEARANCE + 8, paddingTop: 0 },
  stack: { gap: 16 },
  credit: { paddingHorizontal: 2 },
  breaking: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  meta: { flexDirection: "row", alignItems: "center", gap: 10 },
  center: { textAlign: "center" },
  why: { padding: 16, gap: 8 },
});
