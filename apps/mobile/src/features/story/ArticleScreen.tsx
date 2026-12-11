import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  AdaImage,
  AppText,
  Button,
  ContentColumn,
  EmptyState,
  ErrorState,
  Headline,
  KeyPoints,
  PressableScale,
  ScreenTopBar,
  SkeletonList,
  SourceBadge,
  useGutter,
} from "@/components";
import { isGone, useArticle, useRecordHistory } from "@/data";
import { IconButton } from "@/features/common/IconButton";
import { useNav } from "@/features/common/nav";
import { openOutbound } from "@/features/common/outbound";
import { ShareSheet } from "@/features/share/ShareSheet";
import { useT } from "@/features/strings";
import { categoryLabel } from "@/lib/categories";
import { useLayoutClass, useTheme } from "@/theme";
import { AuthorRow, LikeRow, TranslationCard } from "./EngageBlocks";
import { MoreSheet } from "./MoreSheet";
import { ReportSheet } from "./ReportSheet";
import { H, SummaryBlock, TopicChips } from "./sections";

/** Article page: Ada's own indexable page for one publisher item; the publisher is only a CTA at the end. */
export default function ArticleScreen() {
  const { ref } = useLocalSearchParams<{ ref: string }>();
  const t = useT();
  const { colors, radii } = useTheme();
  const { isTablet } = useLayoutClass();
  const gutter = useGutter();
  const nav = useNav();
  const q = useArticle(ref ?? "");
  const record = useRecordHistory();
  const d = q.data;
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: record once per story
  useEffect(() => {
    if (d) void record("article", d.shortId, d.headline.text);
  }, [d?.shortId]);

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar
        title={d ? categoryLabel(d.category, t.locale) : undefined}
        onBack={nav.back}
        trailing={
          d ? (
            <View style={styles.actions}>
              <IconButton icon="Share2" label={t("action.share")} onPress={() => setShareOpen(true)} />
              <IconButton icon="Ellipsis" label={t("story.more")} onPress={() => setMoreOpen(true)} />
            </View>
          ) : null
        }
      />
      {q.isLoading ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter }}>
          <SkeletonList count={1} />
        </ScrollView>
      ) : q.isError ? (
        isGone(q.error) ? (
          <EmptyState
            title={t("f.goneTitle")}
            body={t("f.goneBody")}
            actionLabel={t("f.goHome")}
            onAction={() => nav.router.replace("/")}
          />
        ) : (
          <ErrorState onAction={() => void q.refetch()} />
        )
      ) : d ? (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}
          showsVerticalScrollIndicator={false}
        >
          <ContentColumn max={720}>
            <View style={styles.stack}>
              <View style={styles.media}>
                <AdaImage
                  image={d.image}
                  category={d.category}
                  aspectRatio={isTablet ? 21 / 9 : 4 / 3}
                  style={styles.image}
                  priority="high"
                />
                {d.image?.credit ? (
                  <AppText variant="caption" color="text3">
                    {t("story.imageCredit", { credit: d.image.credit })}
                  </AppText>
                ) : null}
              </View>
              <Headline headline={d.headline} variant="h1" toggle />
              <View style={styles.meta}>
                <SourceBadge source={d.source} size={32} />
                <AppText variant="caption" color="text3">
                  {`· ${t.relative(d.publishedAt)}`}
                </AppText>
              </View>
              {d.author ? <AuthorRow name={d.author} authorKey={d.authorKey} /> : null}
              {d.lang !== (t.locale === "tr" ? "tr" : "en") ? (
                <TranslationCard
                  articleRef={d.shortId}
                  lang={d.lang}
                  original={{ headline: d.headline.original, excerpt: d.excerpt }}
                />
              ) : null}
              <SummaryBlock summary={d.summary} teaser={d.excerpt} onReport={() => setReportOpen(true)} />
              {d.whyItMatters?.state === "ok" && d.whyItMatters.text ? (
                <View style={[styles.why, { backgroundColor: colors.accentSoft, borderRadius: radii.lg }]}>
                  <AppText variant="label" color="accentText" accessibilityRole="header">
                    {t("story.whyTitle")}
                  </AppText>
                  <AppText variant="body">{d.whyItMatters.text}</AppText>
                </View>
              ) : null}
              <KeyPoints points={d.keyPoints} />
              {d.body.length > 0 ? (
                <View style={styles.stack}>
                  <H>{t("story.bodyTitle")}</H>
                  {d.body.map((p, pi) => (
                    <AppText key={`${pi}-${p.slice(0, 40)}`} variant="bodyLg">
                      {p}
                    </AppText>
                  ))}
                </View>
              ) : d.summary.state === "ok" && d.excerpt ? (
                <View style={styles.stack}>
                  <AppText variant="overline" color="text3">
                    {t("story.excerptLabel")}
                  </AppText>
                  <AppText variant="body" color="text2">
                    {d.excerpt}
                  </AppText>
                </View>
              ) : null}
              <View style={styles.stack}>
                <Button
                  label={t("story.originalCta")}
                  iconEnd="ExternalLink"
                  block
                  onPress={() => void openOutbound(d.outbound, "article", d.shortId)}
                />
                <AppText variant="caption" color="text3" style={styles.center}>
                  {t("story.moreAt", { domain: d.outbound.domain })}
                </AppText>
              </View>
              {d.story ? (
                <PressableScale
                  accessibilityRole="link"
                  accessibilityLabel={`${t("story.partOf")}: ${d.story.headline}`}
                  onPress={() =>
                    nav.story(
                      d.story ? { slug: d.story.slug, shortId: d.story.shortId } : { slug: "", shortId: "" },
                    )
                  }
                  style={[styles.partOf, { backgroundColor: colors.brandSoft, borderRadius: radii.md }]}
                >
                  <AppText variant="overline" color="brandSoftText">
                    {t("story.partOf")}
                  </AppText>
                  <AppText variant="cardCompact" color="brandSoftText">
                    {d.story.headline}
                  </AppText>
                  <AppText variant="caption" color="brandSoftText">
                    {t("story.fromStory", { count: d.story.sourceCount })}
                  </AppText>
                </PressableScale>
              ) : null}
              <TopicChips
                topics={d.topics}
                onPress={(slug) => nav.router.push({ pathname: "/topic/[slug]", params: { slug } })}
              />
              {d.related.length > 0 ? (
                <View style={styles.stack}>
                  <H>{t("story.relatedTitle")}</H>
                  {d.related.slice(0, 4).map((r) => (
                    <PressableScale
                      key={r.id}
                      accessibilityRole="link"
                      accessibilityLabel={`${r.headline.text}. ${r.source.name}`}
                      onPress={() => nav.article(r)}
                      style={styles.relRow}
                    >
                      <SourceBadge source={r.source} />
                      <AppText variant="cardCompact" numberOfLines={3}>
                        {r.headline.text}
                      </AppText>
                    </PressableScale>
                  ))}
                </View>
              ) : null}
              <LikeRow subject="article" shortId={d.shortId} />
              <Button
                variant="ghost"
                icon="Flag"
                label={t("action.wrong")}
                onPress={() => setReportOpen(true)}
              />
            </View>
          </ContentColumn>
        </ScrollView>
      ) : null}
      {d ? (
        <>
          <ShareSheet
            input={{ shortId: d.shortId, headline: d.headline.text, path: d.path, subject: "article" }}
            visible={shareOpen}
            onClose={() => setShareOpen(false)}
          />
          <MoreSheet
            visible={moreOpen}
            onClose={() => setMoreOpen(false)}
            source={d.source}
            topics={d.topics}
            onReport={() => setReportOpen(true)}
          />
          <ReportSheet
            target={{ targetKind: "article", targetShortId: d.shortId, aiKind: "summary" }}
            visible={reportOpen}
            onClose={() => setReportOpen(false)}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  actions: { flexDirection: "row", alignItems: "center" },
  content: { paddingBottom: 64, paddingTop: 4 },
  stack: { gap: 16 },
  media: { gap: 6 },
  image: { borderRadius: 16, overflow: "hidden" },
  meta: { flexDirection: "row", alignItems: "center", gap: 8 },
  center: { textAlign: "center" },
  why: { padding: 16, gap: 8 },
  partOf: { padding: 14, gap: 4 },
  relRow: { gap: 6, paddingVertical: 4 },
});
