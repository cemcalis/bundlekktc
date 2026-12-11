import { CATEGORIES } from "@ada/shared";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Icon, PressableScale, Sheet } from "@/components";
import { useFollows, useToggleFollow, useTopics } from "@/data";
import { useNav } from "@/features/common/nav";
import { categoryLabel } from "@/lib/categories";
import { useTheme } from "@/theme";
import { TAB_MY_ADA, topicKey } from "./home-tabs";
import { MarketsPanel } from "./MarketsPanel";
import { useRH } from "./strings";

/**
 * Menu sheet of the home feed (Bundle's drawer, ours with more): markets and weather, "Benim Ada'm", the topics you
 * follow and this week's busiest topics, both with real story counts and one-tap follow / unfollow, and the categories.
 */
export function TopicDrawer({
  visible,
  onClose,
  onSelectTab,
}: {
  visible: boolean;
  onClose: () => void;
  onSelectTab: (key: string) => void;
}) {
  const rh = useRH();
  const nav = useNav();
  const { colors } = useTheme();
  const topics = useTopics();
  const follows = useFollows().data ?? [];
  const toggle = useToggleFollow();
  const followed = useMemo(
    () => new Set(follows.filter((f) => f.kind === "topic").map((f) => f.ref)),
    [follows],
  );
  const items = topics.data?.items ?? [];
  const mine = items.filter((x) => followed.has(x.slug));
  // Busiest first (the API sorts by real 7-day story counts); quiet weeks still offer topics, just without a count.
  const suggested = items.filter((x) => !followed.has(x.slug)).slice(0, 10);
  const anyBusy = suggested.some((x) => (x.storyCount7d ?? 0) > 0);

  const pick = (key: string) => {
    onClose();
    onSelectTab(key);
  };
  const row = (x: (typeof items)[number], isFollowed: boolean) => (
    <View key={x.slug} style={styles.row}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${x.name}. ${rh("rh.drawer.count", { count: x.storyCount7d ?? 0 })}`}
        onPress={() => {
          if (isFollowed) pick(topicKey(x.slug));
          else {
            onClose();
            nav.router.push({ pathname: "/topic/[slug]", params: { slug: x.slug } });
          }
        }}
        style={styles.rowMain}
      >
        <AppText variant="body" color="text1" numberOfLines={1}>
          {x.name}
        </AppText>
        {(x.storyCount7d ?? 0) > 0 ? (
          <AppText variant="caption" color="text3">
            {rh("rh.drawer.count", { count: x.storyCount7d ?? 0 })}
          </AppText>
        ) : null}
      </PressableScale>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={rh(isFollowed ? "rh.unfollowA11y" : "rh.followA11y", { name: x.name })}
        accessibilityState={{ selected: isFollowed }}
        haptic="tap"
        onPress={() => toggle.mutate({ kind: "topic", ref: x.slug, follow: !isFollowed })}
        style={[
          styles.follow,
          isFollowed
            ? { borderColor: colors.border, backgroundColor: "transparent" }
            : { borderColor: colors.brand, backgroundColor: colors.brandSoft },
        ]}
      >
        <Icon name={isFollowed ? "Check" : "Plus"} size={16} color={isFollowed ? "text2" : "brandSoftText"} />
        <AppText variant="labelSm" color={isFollowed ? "text2" : "brandSoftText"}>
          {rh(isFollowed ? "rh.unfollow" : "rh.follow")}
        </AppText>
      </PressableScale>
    </View>
  );

  return (
    <Sheet visible={visible} onClose={onClose} title={rh("rh.drawer.title")} maxHeightRatio={0.9}>
      <View style={styles.body}>
        <MarketsPanel />
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={rh("rh.drawer.mine")}
          onPress={() => pick(TAB_MY_ADA)}
          style={styles.link}
        >
          <Icon name="Heart" size={20} color="brand" />
          <AppText variant="label" color="text1" style={styles.flex}>
            {rh("rh.drawer.mine")}
          </AppText>
          <Icon name="ChevronRight" size={18} color="text3" directional />
        </PressableScale>

        <View style={styles.section}>
          <AppText variant="overline" color="text2" accessibilityRole="header">
            {rh("rh.drawer.following")}
          </AppText>
          {mine.length > 0 ? (
            mine.map((x) => row(x, true))
          ) : (
            <AppText variant="bodySm" color="text3">
              {rh("rh.drawer.followingEmpty")}
            </AppText>
          )}
        </View>

        {suggested.length > 0 ? (
          <View style={styles.section}>
            <AppText variant="overline" color="text2" accessibilityRole="header">
              {rh(anyBusy ? "rh.drawer.trending" : "rh.drawer.discover")}
            </AppText>
            {suggested.map((x) => row(x, false))}
          </View>
        ) : topics.isError ? (
          <AppText variant="bodySm" color="text3">
            {rh("rh.drawer.loadFailed")}
          </AppText>
        ) : null}

        <View style={styles.section}>
          <AppText variant="overline" color="text2" accessibilityRole="header">
            {rh("rh.drawer.categories")}
          </AppText>
          {CATEGORIES.map((c) => (
            <PressableScale
              key={c.slug}
              accessibilityRole="button"
              accessibilityLabel={categoryLabel(c.slug, rh.locale)}
              onPress={() => pick(c.slug)}
              style={styles.cat}
            >
              <AppText variant="body" color="text1" style={styles.flex}>
                {categoryLabel(c.slug, rh.locale)}
              </AppText>
              <Icon name="ChevronRight" size={18} color="text3" directional />
            </PressableScale>
          ))}
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 18, paddingBottom: 16 },
  section: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52 },
  rowMain: { flex: 1, minHeight: 52, justifyContent: "center", gap: 1 },
  follow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  link: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52 },
  cat: { flexDirection: "row", alignItems: "center", minHeight: 48 },
});
