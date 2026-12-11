import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AiLabel, AppText, Button, Sheet, Skeleton } from "@/components";
import { track, useStory } from "@/data";
import { usePT } from "@/features/catalog/strings";
import { HeadlineMark } from "@/features/clickbait/HeadlineMark";
import { ReportHeadlineLink } from "@/features/clickbait/ReportHeadlineLink";
import { refOf } from "@/features/common/nav";
import { useTheme } from "@/theme";
import { pickSummary } from "./content";
import { readerHref } from "./href";
import { closeSummary, useSummaryTarget } from "./summary-bus";

/** Card "Özet" pill target: AI (or extractive) summary, why it matters, key points, jump to story / reader. */
export function SummaryHost() {
  const target = useSummaryTarget();
  const [last, setLast] = useState(target);
  useEffect(() => {
    if (target) setLast(target);
  }, [target]);
  if (!last) return null;
  return <SummaryBody target={last} visible={!!target} />;
}

function SummaryBody({
  target,
  visible,
}: {
  target: NonNullable<ReturnType<typeof useSummaryTarget>>;
  visible: boolean;
}) {
  const t = usePT();
  const router = useRouter();
  const { colors, radii } = useTheme();
  const story = useStory(visible ? target.shortId : "");
  const d = story.data;
  const sum = d ? pickSummary(d) : null;
  useEffect(() => {
    if (visible) track("summary_expand", { shortId: target.shortId });
  }, [visible, target.shortId]);
  const go = (to: "story" | "reader") => {
    closeSummary();
    router.push(
      to === "story"
        ? { pathname: "/story/[ref]", params: { ref: refOf(target) } }
        : readerHref(refOf(target)),
    );
  };
  return (
    <Sheet
      visible={visible}
      onClose={closeSummary}
      title={t("p.summary.title")}
      footer={
        <View style={styles.footer}>
          <Button block label={t("p.summary.open")} iconEnd="ChevronRight" onPress={() => go("story")} />
          <Button
            block
            variant="secondary"
            icon="BookOpen"
            label={t("p.summary.reader")}
            onPress={() => go("reader")}
          />
        </View>
      }
    >
      <View style={styles.body}>
        <AppText variant="h2" accessibilityRole="header">
          {(d?.headline ?? target.headline).text}
        </AppText>
        <HeadlineMark headline={d?.headline ?? target.headline} />
        {story.isLoading ? (
          <View style={styles.body}>
            <Skeleton height={16} />
            <Skeleton height={16} />
            <Skeleton height={16} width="70%" />
          </View>
        ) : story.isError || !sum ? (
          <AppText variant="body" color="text2">
            {t("p.summary.failed")}
          </AppText>
        ) : (
          <>
            {sum.ai ? (
              <AiLabel label={sum.label || t("p.summary.ai")} sourceCount={d?.sourceCount} />
            ) : (
              <AppText variant="overline" color="text3">
                {t("p.summary.extractive")}
              </AppText>
            )}
            <AppText variant="body">{sum.text}</AppText>
            {d?.whyItMatters?.state === "ok" && d.whyItMatters.text ? (
              <View style={[styles.why, { backgroundColor: colors.bgSunken, borderRadius: radii.md }]}>
                <AppText variant="labelSm" color="brandSoftText">
                  {t("p.summary.why")}
                </AppText>
                <AppText variant="bodySm">{d.whyItMatters.text}</AppText>
              </View>
            ) : null}
            {d && d.keyPoints.length > 0 ? (
              <View style={styles.body}>
                <AppText variant="labelSm" color="text2">
                  {t("p.summary.points")}
                </AppText>
                {d.keyPoints.slice(0, 4).map((p) => (
                  <View key={p.text} style={styles.point}>
                    <View style={[styles.dot, { backgroundColor: colors.brand }]} />
                    <AppText variant="bodySm" style={styles.flex}>
                      {p.text}
                    </AppText>
                  </View>
                ))}
              </View>
            ) : null}
            <ReportHeadlineLink shortId={target.shortId} headline={d?.headline ?? target.headline} />
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 12 },
  footer: { gap: 8 },
  why: { padding: 14, gap: 4 },
  point: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 8 },
});
