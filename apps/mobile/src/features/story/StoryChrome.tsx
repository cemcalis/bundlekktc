import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { runOnJS, type SharedValue, useAnimatedReaction } from "react-native-reanimated";
import { DirChevron, GlassHeader, GlassSurface, PressableScale } from "@/components";
import { useStory } from "@/data";
import { usePT } from "@/features/catalog/strings";
import { detailToCard, useBookmarks } from "@/features/common/bookmark";
import { IconButton } from "@/features/common/IconButton";
import { refOf, useNav } from "@/features/common/nav";
import { useRH } from "@/features/feed/strings";
import { readerHref } from "@/features/reader/href";
import { TypographySheet } from "@/features/reader/TypographySheet";
import { useST } from "@/features/settings/senior-strings";
import { ShareSheet } from "@/features/share/ShareSheet";
import { useT } from "@/features/strings";
import { categoryLabel } from "@/lib/categories";
import { useTheme } from "@/theme";
import { StoryActionBar, useBarLabels } from "./ActionBar";
import { MoreSheet } from "./MoreSheet";
import { ReportSheet } from "./ReportSheet";
import { spokenText } from "./StoryPageBody";
import { useStoryTypography } from "./typography-store";
import { useSpeech } from "./useSpeech";

/**
 * The photo hero sits under the status bar: light status icons while it is visible (a light-theme dark-icon bar
 * was unreadable on the dark scrim, found on the iOS 27 simulator), the theme default once scrolled past it.
 */
function HeroStatusBar({ scrollY, threshold }: { scrollY: SharedValue<number>; threshold: number }) {
  const { isDark } = useTheme();
  const [overHero, setOverHero] = useState(true);
  useAnimatedReaction(
    () => scrollY.value < threshold,
    (now, prev) => {
      if (now !== prev) runOnJS(setOverHero)(now);
    },
  );
  return <StatusBar style={overHero || isDark ? "light" : "dark"} />;
}

export interface StoryChromeProps {
  storyRef: string;
  index: number;
  total: number;
  scrollY: SharedValue<number>;
  heroH: number;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  reportOpen: boolean;
  setReportOpen: (open: boolean) => void;
}

/**
 * Persistent chrome of the story pager: glass header (back, position, previous/next, more), the labelled bottom
 * action bar and every sheet. It follows the visible story and never moves while the pages slide underneath.
 */
export function StoryChrome({
  storyRef,
  index,
  total,
  scrollY,
  heroH,
  onPrev,
  onNext,
  reportOpen,
  setReportOpen,
}: StoryChromeProps) {
  const t = useT();
  const pt = usePT();
  const rh = useRH();
  const st = useST();
  const nav = useNav();
  const { senior, isSenior } = useTheme();
  const labels = useBarLabels();
  const bookmarks = useBookmarks();
  const typography = useStoryTypography();
  const story = useStory(storyRef);
  const d = story.data;
  const [shareOpen, setShareOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sizeOpen, setSizeOpen] = useState(false);
  const lead = d?.sources.find((s) => s.isFirst) ?? d?.sources[0];
  const saved = d ? bookmarks.ids.has(d.shortId) : false;
  const speech = useSpeech(d ? spokenText(d) : "", "tr-TR"); // story text is Turkish in every UI language
  const bigListen = senior.enabled && senior.readAloud;
  const stopSpeech = speech.stop;
  // biome-ignore lint/correctness/useExhaustiveDependencies: stop reading when the reader moves to another story
  useEffect(() => stopSpeech, [storyRef]);

  const actions = d
    ? [
        {
          key: "back",
          icon: "ChevronLeft" as const,
          label: rh("rh.bar.back"),
          a11y: t("a.common.back"),
          directional: true,
          onPress: nav.back,
        },
        // Kolay mod keeps its own text size setting; one fewer button keeps the bar big and calm.
        ...(isSenior
          ? []
          : [
              {
                key: "size",
                icon: "ALargeSmall" as const,
                label: rh("rh.bar.sizeShort"), // one line like the other labels; VoiceOver still says "Yazı boyutu"
                a11y: rh("rh.bar.size"),
                onPress: () => setSizeOpen(true),
              },
            ]),
        {
          key: "save",
          icon: "Bookmark" as const,
          label: saved ? labels.saved : labels.save,
          a11y: saved ? t("a.story.bookmarkRemove") : t("a.story.bookmarkAdd"),
          onPress: () => bookmarks.onToggle(detailToCard(d)),
          active: saved,
          fill: saved,
        },
        { key: "share", icon: "Share2" as const, label: labels.share, onPress: () => setShareOpen(true) },
        ...(bigListen
          ? []
          : [
              {
                key: "listen",
                icon: speech.playing ? ("X" as const) : ("Headphones" as const),
                label: speech.playing ? rh("rh.bar.stop") : rh("rh.bar.listen"),
                a11y: speech.playing ? st("listen.stop") : rh("rh.bar.listenA11y"),
                onPress: speech.toggle,
                active: speech.playing,
              },
            ]),
      ]
    : [];

  return (
    <>
      {d ? (
        <>
          <ShareSheet
            input={{ shortId: d.shortId, headline: d.headline.text, path: d.path, subject: "story" }}
            visible={shareOpen}
            onClose={() => setShareOpen(false)}
          />
          <MoreSheet
            visible={moreOpen}
            onClose={() => setMoreOpen(false)}
            source={lead?.source ?? null}
            topics={d.topics}
            onReport={() => setReportOpen(true)}
            onReader={() => nav.router.push(readerHref(refOf(d)))}
            readerLabel={pt("p.reader.title")}
          />
          <ReportSheet
            target={{ targetKind: "story", targetShortId: d.shortId, aiKind: "summary" }}
            visible={reportOpen}
            onClose={() => setReportOpen(false)}
          />
          <TypographySheet
            visible={sizeOpen}
            onClose={() => setSizeOpen(false)}
            prefs={typography.prefs}
            update={typography.update}
          />
          <StoryActionBar label={rh("rh.bar.label")} actions={actions} />
          <HeroStatusBar scrollY={scrollY} threshold={heroH * 0.7} />
        </>
      ) : null}
      <GlassHeader
        scrollY={scrollY}
        blurName={`story-${index}`}
        title={d ? categoryLabel(d.category, t.locale) : undefined}
        leading={
          <GlassSurface tier="icon" radius={22} style={styles.cluster}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t("a.common.back")}
              haptic="tap"
              onPress={nav.back}
              style={styles.clusterBtn}
            >
              <DirChevron dir="back" size={22} />
            </PressableScale>
          </GlassSurface>
        }
        trailing={
          d ? (
            <GlassSurface tier="icon" radius={22} style={styles.cluster}>
              {total > 1 ? (
                <>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`${rh("rh.prev")}. ${rh("rh.position", { n: index + 1, total })}`}
                    accessibilityState={{ disabled: !onPrev }}
                    disabled={!onPrev}
                    haptic="tap"
                    onPress={() => onPrev?.()}
                    style={[styles.clusterBtn, onPrev ? null : styles.dim]}
                  >
                    <DirChevron dir="back" size={22} />
                  </PressableScale>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={rh("rh.next")}
                    accessibilityState={{ disabled: !onNext }}
                    disabled={!onNext}
                    haptic="tap"
                    onPress={() => onNext?.()}
                    style={[styles.clusterBtn, onNext ? null : styles.dim]}
                  >
                    <DirChevron dir="next" size={22} />
                  </PressableScale>
                </>
              ) : null}
              <IconButton icon="Ellipsis" label={t("story.more")} onPress={() => setMoreOpen(true)} />
            </GlassSurface>
          ) : null
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  cluster: { flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: 2 },
  clusterBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.35 },
});
