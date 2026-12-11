import type { StoryCard } from "@ada/shared";
import { LinearGradient } from "expo-linear-gradient";
import { memo } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import {
  AdaImage,
  AppText,
  BlurSource,
  Button,
  blurTargetRef,
  GlassChip,
  GlassSurface,
  Icon,
  SourceBadge,
} from "@/components";
import { useHeadline } from "@/components/Headline";
import { useStory } from "@/data";
import { usePT } from "@/features/catalog/strings";
import { HeadlineMark } from "@/features/clickbait/HeadlineMark";
import { ReportHeadlineLink } from "@/features/clickbait/ReportHeadlineLink";
import { IconButton } from "@/features/common/IconButton";
import { pickSummary } from "@/features/reader/content";
import { useT } from "@/features/strings";
import { categoryLabel } from "@/lib/categories";
import { useTheme } from "@/theme";
import { clampWords } from "./summary";

export interface KisaCardProps {
  story: StoryCard;
  /** Deck slot (`p`/`c`/`n`): names this card's Android blur target (the photo the glass sheet blurs). */
  slot: string;
  /** Only the active card (and its neighbours) fetch the full summary. */
  active: boolean;
  bookmarked: boolean;
  onOpen: () => void;
  onBookmark: () => void;
  onShare: () => void;
}

/** One Kısa card: photo with scrim, our neutral headline (original one tap away), a 60-word summary, actions. */
function KisaCardImpl({ story, slot, active, bookmarked, onOpen, onBookmark, onShare }: KisaCardProps) {
  const t = usePT();
  const f = useT();
  const { colors, radii, onImage, scrim } = useTheme();
  const { fontScale, height } = useWindowDimensions();
  const detail = useStory(active ? story.shortId : "");
  const sum = detail.data ? pickSummary(detail.data) : null;
  const headline = useHeadline(story.headline);
  const body = clampWords(sum?.text ?? story.teaser);
  const small = height < 720; // iPhone SE class: smaller photo band, shorter text so the actions stay visible
  const imageH = Math.round(Math.min(340, height * (small ? 0.26 : 0.32)));
  const target = blurTargetRef(`kisa-${slot}`);
  return (
    <View style={[styles.card, { backgroundColor: colors.bg }]}>
      {/* Full-bleed photo: the glass sheet below blurs it (also the Android blur target). */}
      <BlurSource name={`kisa-${slot}`} style={StyleSheet.absoluteFill}>
        <AdaImage
          image={story.image}
          category={story.category}
          style={{ ...styles.photo, height: imageH + 48 }}
          priority={active ? "high" : "normal"}
          recyclingKey={story.id}
        />
        <LinearGradient colors={[scrim.colors[1], scrim.colors[0]]} locations={[0, 1]} style={styles.scrim} />
      </BlurSource>
      <View style={styles.over}>
        <GlassChip tint={story.image?.dominantColor ?? undefined}>
          <AppText variant="labelSm" color={onImage}>
            {categoryLabel(story.category, t.locale)}
          </AppText>
        </GlassChip>
      </View>
      <View style={[styles.sheet, { top: imageH - 24 }]}>
        <GlassSurface
          thick
          floating
          material="lite"
          interactive={false}
          blurTarget={target}
          blurKey={slot}
          tint={story.image?.dominantColor ?? undefined}
          radius={radii.xxl}
          clipStyle={{ borderBottomStartRadius: 0, borderBottomEndRadius: 0 }}
          style={styles.glass}
        >
          <ScrollView
            scrollEnabled={fontScale > 1.3}
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
            style={styles.flex}
          >
            <AppText
              variant="h2"
              numberOfLines={small ? 3 : 5}
              maxFontSizeMultiplier={1.3}
              accessibilityRole="header"
            >
              {headline.text}
            </AppText>
            <HeadlineMark headline={story.headline} />
            <View style={styles.meta}>
              <SourceBadge source={story.sources[0]} short />
              {story.sourceCount > 1 ? (
                <AppText variant="caption" color="text3">
                  +{story.sourceCount - 1}
                </AppText>
              ) : null}
              <AppText variant="caption" color="text3">
                · {t.relative(story.updatedAt)}
              </AppText>
            </View>
            <AppText
              variant="body"
              color="text1"
              numberOfLines={fontScale > 1.3 ? undefined : small ? 3 : 5}
              maxFontSizeMultiplier={1.3}
            >
              {body}
            </AppText>
            {sum?.ai ? (
              <View style={styles.ai}>
                <Icon name="Sparkles" size={14} color="brandSoftText" />
                <AppText variant="caption" color="text3">
                  {sum.label}
                </AppText>
              </View>
            ) : null}
            <ReportHeadlineLink shortId={story.shortId} headline={story.headline} />
          </ScrollView>
          <View style={styles.actions}>
            <View style={styles.flex}>
              <Button block iconEnd="ChevronRight" label={t("p.kisa.more")} onPress={onOpen} />
            </View>
            <IconButton
              icon="Bookmark"
              label={bookmarked ? f("a.story.bookmarkRemove") : f("a.story.bookmarkAdd")}
              active={bookmarked}
              fill={bookmarked}
              onPress={onBookmark}
            />
            <IconButton icon="Share2" label={f("action.share")} onPress={onShare} />
          </View>
        </GlassSurface>
      </View>
    </View>
  );
}

export const KisaCard = memo(KisaCardImpl);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { flex: 1 },
  // Photo only fills the top band: a full-card cover crop zoomed landscape photos about 3.5x (faces cut to the eyes).
  photo: { position: "absolute", start: 0, end: 0, top: 0 },
  // Top fade (status bar + category chip legibility); the scrim token runs transparent to dark, so it is reversed here.
  scrim: { position: "absolute", start: 0, end: 0, top: 0, height: 120, opacity: 0.55 },
  over: { position: "absolute", start: 16, top: 12, flexDirection: "row" },
  sheet: { position: "absolute", start: 0, end: 0, bottom: 0 },
  glass: { flex: 1 },
  body: { padding: 20, paddingTop: 28, gap: 12 },
  meta: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  ai: { flexDirection: "row", alignItems: "center", gap: 6 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingTop: 8,
  },
});
