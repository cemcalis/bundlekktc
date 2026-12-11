import { useLocalSearchParams } from "expo-router";
import { type ReactNode, useMemo, useState } from "react";
import { Platform, ScrollView, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import {
  AiLabel,
  AppText,
  Banner,
  Button,
  ErrorState,
  GlassScene,
  GlassSurface,
  Icon,
  PressableScale,
  ScreenTopBar,
  SkeletonList,
  useGutter,
} from "@/components";
import { useHeadline } from "@/components/Headline";
import { track, useIsOnline, useStory } from "@/data";
import { usePT } from "@/features/catalog/strings";
import { HeadlineMark } from "@/features/clickbait/HeadlineMark";
import { ReportHeadlineLink } from "@/features/clickbait/ReportHeadlineLink";
import { useNav } from "@/features/common/nav";
import { openOutbound } from "@/features/common/outbound";
import { useOfflineStory } from "@/features/offline/hooks";
import { useTheme } from "@/theme";
import { readingMinutes, toReaderData } from "./content";
import { READER_LEADING, READER_SIZES, useReaderPrefs } from "./prefs";
import { TypographySheet } from "./TypographySheet";

/** System serif for long reading (the display face is only loaded in semi-bold). */
const SERIF = Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, serif" });
/** Sepia paper: no glass, no Aura (a flat sheet of paper). */
function SepiaBackdrop({ children }: { children: ReactNode }) {
  return <View style={styles.flex}>{children}</View>;
}

const SEPIA = { bg: "#F4ECD8", ink: "#3B2F1E", sub: "#6B5A43", line: "#E2D5B8" }; // ada-allow-color: reader sepia paper

/** Reader mode of OUR content (summary, key points, synthesis) with typography controls and offline fallback. */
export default function ReaderScreen() {
  const { ref } = useLocalSearchParams<{ ref: string }>();
  const id = String(ref ?? "");
  const shortId = id.slice(id.lastIndexOf("-") + 1);
  const t = usePT();
  const nav = useNav();
  const gutter = useGutter();
  const online = useIsOnline();
  const { colors, radii, scheme, text } = useTheme();
  const { prefs, update } = useReaderPrefs();
  const [typeOpen, setTypeOpen] = useState(false);
  const story = useStory(id);
  const stored = useOfflineStory(shortId, !story.data);
  const detail = story.data ?? stored.data ?? null;
  const fromOffline = !story.data && !!stored.data;
  const data = useMemo(() => (detail ? toReaderData(detail) : null), [detail]);
  const headline = useHeadline(
    data?.headline ?? ({ text: "", original: "", isAi: false, label: "" } as never),
  );

  const sepia = prefs.paper === "sepia" && scheme === "light";
  const bg = sepia ? SEPIA.bg : colors.bg;
  const ink = sepia ? SEPIA.ink : colors.text1;
  const sub = sepia ? SEPIA.sub : colors.text2;
  const size = READER_SIZES[prefs.size] ?? 18;
  const lead = READER_LEADING[prefs.leading] ?? 1.65;
  const family = prefs.face === "serif" ? SERIF : text("body").fontFamily;
  const body = {
    fontFamily: family,
    fontSize: size,
    lineHeight: Math.round(size * lead),
    color: ink,
  } as const;
  /** Glass card on the Aura backdrop; sepia paper stays a flat sheet of paper. */
  const panel = (children: ReactNode, style: StyleProp<ViewStyle>) =>
    sepia ? (
      <View style={style}>{children}</View>
    ) : (
      <GlassSurface material="lite" interactive={false} radius={radii.xl} style={style}>
        {children}
      </GlassSurface>
    );
  const loading = (story.isLoading || stored.isLoading) && !data;

  const Backdrop = sepia ? SepiaBackdrop : GlassScene;
  return (
    <View style={[styles.flex, { backgroundColor: bg }]}>
      <Backdrop>
        <ScreenTopBar
          title={t("p.reader.title")}
          onBack={nav.back}
          trailing={
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t("p.reader.typography")}
              haptic="tap"
              onPress={() => setTypeOpen(true)}
              style={styles.iconBtn}
            >
              <Icon name="ALargeSmall" size={24} color={sepia ? SEPIA.ink : "text1"} />
            </PressableScale>
          }
        />
        {loading ? (
          <ScrollView contentContainerStyle={{ paddingHorizontal: gutter }}>
            <SkeletonList count={1} />
          </ScrollView>
        ) : !data ? (
          <ErrorState
            body={online ? undefined : t("p.reader.notAvailable")}
            onAction={() => void story.refetch()}
          />
        ) : (
          <ScrollView contentContainerStyle={[styles.content, { paddingHorizontal: gutter }]}>
            <View style={styles.col}>
              {fromOffline ? <Banner tone="info" message={t("p.reader.offlineCopy")} /> : null}
              <AppText
                variant="h1"
                accessibilityRole="header"
                style={{ color: ink, fontFamily: text("h1").fontFamily }}
              >
                {headline.text}
              </AppText>
              <HeadlineMark headline={data.headline} />
              <AppText variant="caption" style={{ color: sub }}>
                {t("p.reader.minutes", { count: readingMinutes(data.words) })}
              </AppText>
              {data.correction ? <Banner tone="info" message={data.correction.note} /> : null}
              {data.electionNotice ? <Banner tone="info" message={data.electionNotice} /> : null}

              {data.summary ? (
                <View style={styles.block}>
                  {data.summary.ai ? <AiLabel label={data.summary.label} /> : null}
                  <AppText style={body} selectable>
                    {data.summary.text}
                  </AppText>
                </View>
              ) : null}

              {data.keyPoints.length > 0
                ? panel(
                    data.keyPoints.map((p) => (
                      <View key={p.text} style={styles.point}>
                        <View style={[styles.dot, { backgroundColor: sepia ? SEPIA.ink : colors.brand }]} />
                        <AppText style={[body, styles.flex]} selectable>
                          {p.text}
                        </AppText>
                      </View>
                    )),
                    sepia ? styles.block : styles.panel,
                  )
                : null}

              {data.synthesis.length > 0 ? (
                <View style={styles.block}>
                  <AppText variant="overline" style={{ color: sub }}>
                    {data.synthesisLabel ?? t("p.reader.synthesis")}
                  </AppText>
                  {data.synthesis.map((para, pi) => (
                    <AppText key={`${pi}-${para.slice(0, 40)}`} style={body} selectable>
                      {para}
                    </AppText>
                  ))}
                </View>
              ) : null}

              <AppText variant="caption" style={{ color: sub }}>
                {t("p.reader.ownWords")}
              </AppText>
              <ReportHeadlineLink shortId={data.shortId} headline={data.headline} />

              {panel(
                <>
                  <AppText variant="label" style={{ color: ink }}>
                    {t("p.reader.sources")}
                  </AppText>
                  {data.sources.map((s) => (
                    <Button
                      key={s.source.id}
                      block
                      variant="secondary"
                      iconEnd="ExternalLink"
                      label={`${s.source.name} · ${s.domain}`}
                      disabled={!online}
                      onPress={() => {
                        track("outbound_click", { surface: "reader", domain: s.domain, ref: data.shortId });
                        void openOutbound(
                          { ctaUrl: s.ctaUrl, url: s.ctaUrl, domain: s.domain },
                          "reader",
                          data.shortId,
                        );
                      }}
                    />
                  ))}
                </>,
                sepia ? [styles.block, styles.sources, { borderTopColor: SEPIA.line }] : styles.panel,
              )}
            </View>
          </ScrollView>
        )}
      </Backdrop>
      <TypographySheet visible={typeOpen} onClose={() => setTypeOpen(false)} prefs={prefs} update={update} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: 48, alignItems: "center" },
  col: { width: "100%", maxWidth: 680, gap: 16, paddingTop: 8 },
  block: { gap: 12 },
  point: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 12 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  panel: { padding: 16, gap: 12 },
  sources: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16 },
});
