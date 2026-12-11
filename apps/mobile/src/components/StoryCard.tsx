import type { StoryCard as StoryCardData } from "@ada/shared";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import { type ComponentRef, memo, useEffect, useRef } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { HeadlineMark } from "@/features/clickbait/HeadlineMark";
import { LabelBadge } from "@/features/feed/LabelBadge";
import type { LabelKind } from "@/features/feed/labels";
import { ReasonLine } from "@/features/personalization/ReasonLine";
import { SummaryPill } from "@/features/personalization/SummaryPill";
import { useI18n } from "@/i18n";
import { categoryLabel } from "@/lib/categories";
import { rememberOrigin, useFirstRenderOnly } from "@/lib/motion";
import { useTheme } from "@/theme";
import { AdaImage, resolveImageUrl } from "./AdaImage";
import { AppText } from "./AppText";
import { GlassChip, GlassSurface } from "./Glass";
import { Headline } from "./Headline";
import { Icon } from "./Icon";
import type { IconName } from "./icons";
import { PressableScale } from "./Pressable";
import { SaveButton } from "./SaveButton";
import { SourceBadge } from "./SourceBadge";

export type StoryCardVariant = "hero" | "standard" | "compact" | "row" | "swipe" | "breaking" | "sponsored";

export interface StoryCardProps {
  story: StoryCardData;
  variant?: StoryCardVariant;
  /** Defaults to opening the Ada story page (never the publisher). */
  onPress?: (story: StoryCardData) => void;
  bookmarked?: boolean;
  onToggleBookmark?: (story: StoryCardData) => void;
  /** row variant: rank number (1-based). */
  rank?: number;
  /** sponsored variant: advertiser name. */
  sponsor?: string;
  /** Marks already-read stories (title dims to text2). */
  read?: boolean;
  /** Stagger entry: item index (first 8 animate, 40 ms apart). Omit for lists restored from cache. */
  index?: number;
  /** swipe variant actions. */
  onDismiss?: (story: StoryCardData) => void;
  onOpenSummary?: (story: StoryCardData) => void;
  /** Honest label (En çok okunan / Senin için / Öne çıkan), decided by the feed from real data. */
  badge?: LabelKind | null;
}

const CATEGORY_ICON: Record<string, IconName> = {
  gundem: "Newspaper",
  siyaset: "Landmark",
  ekonomi: "TrendingUp",
  spor: "Trophy",
  teknoloji: "Cpu",
  yasam: "Coffee",
  magazin: "Clapperboard",
  dunya: "Globe",
};

const ICON_BY_CATEGORY = (c: string): IconName => CATEGORY_ICON[c] ?? "Newspaper";

function Kicker({ story, tone = "category" }: { story: StoryCardData; tone?: "category" | "light" }) {
  const { category, onImage } = useTheme();
  const { locale } = useI18n();
  const c = category(story.category);
  const fg = tone === "light" ? onImage : c.fill;
  const body = (
    <>
      <Icon name={ICON_BY_CATEGORY(story.category)} size={14} color={fg} />
      <AppText variant="labelSm" color={fg} numberOfLines={1} style={styles.kickerText}>
        {categoryLabel(story.category, locale)}
      </AppText>
    </>
  );
  // Over a photo the kicker becomes a glass chip tinted with the category colour (white ink, AA by wash).
  if (tone === "light") {
    return (
      <GlassChip tint={c.fill} style={styles.glassKicker}>
        {body}
      </GlassChip>
    );
  }
  return <View style={styles.kicker}>{body}</View>;
}

function Meta({ story, light }: { story: StoryCardData; light?: boolean }) {
  const { t, relative } = useI18n();
  const { onImage } = useTheme();
  const lead = story.sources[0];
  const fg = light ? onImage : "text3";
  return (
    <View style={styles.meta}>
      {lead ? <SourceBadge source={lead} short nameColor={light ? onImage : undefined} /> : null}
      <AppText variant="labelSm" color={fg}>
        {`· ${relative(story.flags.updated ? story.updatedAt : story.firstPublishedAt)}`}
      </AppText>
      {story.sourceCount > 1 ? (
        <View style={styles.count}>
          <Icon name="Layers" size={14} color={fg} />
          <AppText variant="labelSm" color={fg}>
            {t("story.sourceCount", { count: story.sourceCount })}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function BookmarkButton({
  story,
  bookmarked,
  onToggle,
  light,
}: {
  story: StoryCardData;
  bookmarked?: boolean;
  onToggle?: (s: StoryCardData) => void;
  light?: boolean;
}) {
  const { t } = useI18n();
  if (!onToggle) return null;
  const btn = (
    <SaveButton
      active={!!bookmarked}
      light={light}
      accessibilityLabel={bookmarked ? t("a.story.bookmarkRemove") : t("a.story.bookmarkAdd")}
      onToggle={() => onToggle(story)}
    />
  );
  if (light) {
    return (
      <GlassSurface tier="image" radius={22} rim style={styles.glassBtn}>
        {btn}
      </GlassSurface>
    );
  }
  return <View style={styles.bookmark}>{btn}</View>;
}

function PulseDot() {
  const { colors, reducedMotion } = useTheme();
  const p = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    p.value = withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false);
  }, [p, reducedMotion]);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - p.value),
    transform: [{ scale: 1 + p.value * 1.6 }],
  }));
  return (
    <View style={styles.pulse}>
      <Animated.View style={[styles.pulseRing, { backgroundColor: colors.onBreaking }, ring]} />
      <View style={[styles.pulseCore, { backgroundColor: colors.onBreaking }]} />
    </View>
  );
}

function BreakingChip() {
  const { colors, radii } = useTheme();
  const { t, intl } = useI18n();
  return (
    <View style={[styles.breakChip, { backgroundColor: colors.breaking, borderRadius: radii.pill }]}>
      <PulseDot />
      <Icon name="Zap" size={14} color="onBreaking" fill />
      <AppText variant="overline" color="onBreaking">
        {t("story.breaking").toLocaleUpperCase(intl)}
      </AppText>
    </View>
  );
}

function StoryCardImpl({
  story,
  variant = "standard",
  onPress,
  bookmarked,
  onToggleBookmark,
  rank,
  sponsor,
  read,
  index,
  onDismiss,
  onOpenSummary,
  badge,
}: StoryCardProps) {
  const { colors, radii, shadow, scrim, isDark, onImage, reducedMotion, isSenior } = useTheme();
  const { t, relative } = useI18n();
  const router = useRouter();
  const imgRef = useRef<ComponentRef<typeof View>>(null);
  const open = () => {
    const go = () =>
      onPress
        ? onPress(story)
        : router.push({ pathname: "/story/[ref]", params: { ref: `${story.slug}-${story.shortId}` } });
    const img = story.image;
    // Hero clone: let it mount before the push (reduced motion: plain push, the Stack's fade plays).
    if (reducedMotion || !img || img.sensitive) {
      rememberOrigin(story.shortId, imgRef.current);
      return go();
    }
    rememberOrigin(
      story.shortId,
      imgRef.current,
      { uri: resolveImageUrl(img.src), width: img.width, height: img.height, color: img.dominantColor },
      go,
    );
  };
  const label = t("a.story.cardLabel", {
    title: story.headline.text,
    source: story.sources[0]?.name ?? "",
    time: relative(story.firstPublishedAt),
    count: story.sourceCount,
  });
  const entering = useFirstRenderOnly("card", index ?? 99);
  // Android draws elevation as a separate shadow pass per rounded, clipped card (slow-draw frames while
  // scrolling): lists get a hairline edge there instead; iOS/web keep the soft shadow (light only).
  const cardLift = (level: 1 | 2) =>
    isDark
      ? null
      : Platform.OS === "android"
        ? { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border }
        : shadow(level);
  const titleColor = read ? "text2" : "text1";

  if (variant === "compact" || variant === "row") {
    return (
      <Animated.View entering={entering}>
        <PressableScale
          compact
          accessibilityRole="link"
          accessibilityLabel={label}
          onPress={open}
          style={[styles.compact, { borderBottomColor: colors.border }]}
        >
          {variant === "row" && rank != null ? (
            <AppText
              variant="display"
              color="text3"
              style={styles.rank}
              accessibilityLabel={t("a.story.rank", { rank: rank ?? 0 })}
              maxFontSizeMultiplier={1.1}
            >
              {String(rank ?? "")}
            </AppText>
          ) : null}
          <View style={styles.compactText}>
            <View style={styles.kickerRow}>
              <Kicker story={story} />
              {badge ? <LabelBadge kind={badge} /> : null}
            </View>
            <Headline headline={story.headline} variant="cardCompact" numberOfLines={3} color={titleColor} />
            <Meta story={story} />
          </View>
          <View
            ref={imgRef}
            style={{
              width: variant === "row" ? 72 : 88,
              borderRadius: variant === "row" ? radii.lg : radii.md,
              overflow: "hidden",
            }}
          >
            <AdaImage
              image={story.image}
              category={story.category}
              aspectRatio={variant === "row" ? 1 : 4 / 3}
              recyclingKey={story.id}
              noFallbackIcon
            />
          </View>
          {variant === "compact" ? (
            <BookmarkButton story={story} bookmarked={bookmarked} onToggle={onToggleBookmark} />
          ) : null}
        </PressableScale>
      </Animated.View>
    );
  }

  if (variant === "hero" || variant === "swipe") {
    const swipe = variant === "swipe";
    return (
      <Animated.View entering={entering}>
        <PressableScale
          accessibilityRole="link"
          accessibilityLabel={label}
          onPress={open}
          style={[
            styles.hero,
            {
              borderRadius: radii.xl,
              minHeight: swipe ? 0 : 300,
              aspectRatio: swipe ? 9 / 14 : undefined,
              ...cardLift(2),
            },
          ]}
        >
          <View ref={imgRef} style={StyleSheet.absoluteFill}>
            <AdaImage
              image={story.image}
              category={story.category}
              recyclingKey={story.id}
              priority={swipe ? "high" : "normal"}
            />
          </View>
          <LinearGradient
            colors={scrim.colors}
            locations={scrim.locations}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View style={styles.heroTop}>
            {story.flags.breaking ? <BreakingChip /> : null}
            <View style={styles.flex} />
            <BookmarkButton story={story} bookmarked={bookmarked} onToggle={onToggleBookmark} light />
          </View>
          <View style={styles.heroBody}>
            <Kicker story={story} tone="light" />
            <Headline
              headline={story.headline}
              variant="cardHero"
              numberOfLines={swipe || isSenior ? 6 : 4}
              color={onImage}
            />
            <Meta story={story} light />
            {swipe ? (
              <View style={styles.swipeActions}>
                <ActionDot icon="X" label={t("a.story.skip")} onPress={() => onDismiss?.(story)} />
                <ActionDot
                  icon="Bookmark"
                  label={bookmarked ? t("a.story.bookmarkRemove") : t("a.story.bookmarkAdd")}
                  onPress={() => onToggleBookmark?.(story)}
                  active={bookmarked}
                />
                <ActionDot
                  icon="Sparkles"
                  label={t("a.story.aiSummary")}
                  onPress={() => onOpenSummary?.(story)}
                />
              </View>
            ) : null}
          </View>
        </PressableScale>
      </Animated.View>
    );
  }

  const breaking = variant === "breaking" || story.flags.breaking;
  return (
    <Animated.View entering={entering}>
      <PressableScale
        accessibilityRole="link"
        accessibilityLabel={sponsor ? `${t("a.story.sponsored")}. ${label}` : label}
        onPress={open}
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderRadius: radii.lg,
            borderColor: colors.border,
            borderWidth: 1,
            ...cardLift(1),
          },
        ]}
      >
        <View ref={imgRef}>
          <AdaImage
            image={story.image}
            category={story.category}
            aspectRatio={16 / 10}
            recyclingKey={story.id}
          />
          {breaking ? (
            <View style={styles.chipFloat}>
              <BreakingChip />
            </View>
          ) : null}
        </View>
        <View style={styles.body}>
          <View style={styles.kickerRow}>
            {sponsor ? (
              <View style={styles.kicker}>
                <Icon name="Megaphone" size={14} color="text3" />
                <AppText variant="overline" color="text3">
                  {t("a.story.sponsored")}
                </AppText>
              </View>
            ) : (
              <Kicker story={story} />
            )}
            {badge && !sponsor ? <LabelBadge kind={badge} /> : null}
            <View style={styles.flex} />
            <BookmarkButton story={story} bookmarked={bookmarked} onToggle={onToggleBookmark} />
          </View>
          <Headline headline={story.headline} variant="cardTitle" numberOfLines={4} color={titleColor} />
          <HeadlineMark headline={story.headline} />
          <AppText variant="bodySm" color="text2" numberOfLines={2}>
            {story.teaser}
          </AppText>
          {sponsor ? (
            <AppText variant="caption" color="text3">
              {t("a.story.sponsoredBy", { name: sponsor })}
            </AppText>
          ) : (
            <View style={styles.metaRow}>
              <Meta story={story} />
              <SummaryPill story={story} />
            </View>
          )}
          {!sponsor ? <ReasonLine reason={story.reason} /> : null}
        </View>
      </PressableScale>
    </Animated.View>
  );
}

function ActionDot({
  icon,
  label,
  onPress,
  active,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
}) {
  const { colors, onImage } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      haptic="tap"
      onPress={onPress}
      style={[styles.actionDot, { backgroundColor: active ? colors.brand : colors.overlay }]}
    >
      <Icon name={icon} size={22} color={active ? "brandContrast" : onImage} fill={active} />
    </PressableScale>
  );
}

/** Memoised: feed cells re-render only when their story or flags change. */
export const StoryCard = memo(StoryCardImpl);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { overflow: "hidden" },
  body: { padding: 16, gap: 10 },
  kickerRow: { flexDirection: "row", alignItems: "center" },
  kicker: { flexDirection: "row", alignItems: "center", gap: 6 },
  kickerText: { flexShrink: 1 },
  glassKicker: { alignSelf: "flex-start" },
  glassBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  meta: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap", flexShrink: 1 },
  metaRow: { gap: 8, alignItems: "flex-start" },
  count: { flexDirection: "row", alignItems: "center", gap: 4 },
  bookmark: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    marginEnd: -10,
    marginVertical: -10,
  },
  compact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  compactText: { flex: 1, gap: 6 },
  rank: { width: 32, textAlign: "center" },
  hero: { overflow: "hidden", justifyContent: "space-between" },
  heroTop: { flexDirection: "row", alignItems: "center", padding: 12, paddingBottom: 0 },
  heroBody: { padding: 20, gap: 10 },
  swipeActions: { flexDirection: "row", justifyContent: "center", gap: 20, paddingTop: 8 },
  actionDot: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  chipFloat: { position: "absolute", top: 12, start: 12 },
  breakChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    alignSelf: "flex-start",
  },
  pulse: { width: 8, height: 8, alignItems: "center", justifyContent: "center" },
  pulseRing: { position: "absolute", width: 8, height: 8, borderRadius: 4 },
  pulseCore: { width: 6, height: 6, borderRadius: 3 },
});
