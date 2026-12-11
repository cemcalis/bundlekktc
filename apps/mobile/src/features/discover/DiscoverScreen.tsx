import { DISTRICTS, type PublicSource, placeName } from "@ada/shared";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  AppText,
  Chip,
  EmptyState,
  Icon,
  PressableScale,
  Screen,
  ScreenHeader,
  SectionHeader,
  Segmented,
  SkeletonList,
  SourceBadge,
  useToast,
} from "@/components";
import { useFollows, useSources, useToggleFollow, useTopics } from "@/data";
import { useNav } from "@/features/common/nav";
import { type FKey, useT } from "@/features/strings";
import { useTheme } from "@/theme";
import { ExploreShortcuts } from "./Shortcuts";

type Seg = "places" | "topics" | "sources";

/** Keşfet: places, topics and sources with one-tap follow; opens hub pages. */
export default function DiscoverScreen() {
  const t = useT();
  const { colors, radii } = useTheme();
  const nav = useNav();
  const toast = useToast();
  const [seg, setSeg] = useState<Seg>("places");
  const topics = useTopics();
  const sources = useSources();
  const follows = useFollows().data ?? [];
  const toggle = useToggleFollow();
  const isF = (kind: string, ref: string) => follows.some((f) => f.kind === kind && f.ref === ref);
  const flip = (kind: "source" | "topic" | "district", ref: string) => {
    const on = !isF(kind, ref);
    toggle.mutate({ kind, ref, follow: on });
    toast.show({ message: on ? t("discover.followed") : t("discover.unfollowed") });
  };

  const placeTopics = useMemo(
    () => (topics.data?.items ?? []).filter((x) => x.kind === "place"),
    [topics.data],
  );
  const themeTopics = useMemo(
    () => (topics.data?.items ?? []).filter((x) => x.kind !== "place"),
    [topics.data],
  );
  const districts = DISTRICTS.filter((d) => d.kind === "district");

  return (
    <Screen glassTitle={t("discover.title")}>
      <ScreenHeader title={t("discover.title")} subtitle={t("discover.subtitle")} />
      <ExploreShortcuts />
      <Segmented
        items={[
          { key: "places", label: t("discover.segment.places") },
          { key: "topics", label: t("discover.segment.topics") },
          { key: "sources", label: t("discover.segment.sources") },
        ]}
        value={seg}
        onChange={setSeg}
        accessibilityLabel={t("discover.title")}
      />
      {follows.length > 0 ? (
        <PressableScale
          accessibilityRole="link"
          accessibilityLabel={`${t("discover.myFollows")} (${follows.length})`}
          onPress={() => nav.router.push("/following")}
          style={[styles.mine, { backgroundColor: colors.brandSoft, borderRadius: radii.md }]}
        >
          <Icon name="Users" size={20} color="brandSoftText" />
          <AppText variant="label" color="brandSoftText" style={styles.flex}>
            {`${t("discover.myFollows")} (${follows.length})`}
          </AppText>
          <Icon name="ChevronRight" size={18} color="brandSoftText" directional />
        </PressableScale>
      ) : null}

      {seg === "places" ? (
        <View style={styles.gap}>
          <SectionHeader title={t("feed.districtTitle")} />
          <View style={styles.wrap}>
            {districts.map((d) => (
              <Chip
                key={d.id}
                variant="follow"
                label={placeName(t.locale, d)}
                selected={isF("district", d.id)}
                onPress={() => flip("district", d.id)}
              />
            ))}
          </View>
          {placeTopics.length > 0 ? <SectionHeader title={t("discover.places")} /> : null}
          <View style={styles.list}>
            {placeTopics.map((tp) => (
              <TopicRow
                key={tp.slug}
                name={tp.name}
                count={tp.storyCount7d}
                following={isF("topic", tp.slug)}
                onFollow={() => flip("topic", tp.slug)}
                onOpen={() => nav.router.push({ pathname: "/topic/[slug]", params: { slug: tp.slug } })}
              />
            ))}
          </View>
        </View>
      ) : null}

      {seg === "topics" ? (
        topics.isLoading ? (
          <SkeletonList count={4} />
        ) : themeTopics.length === 0 ? (
          <EmptyState />
        ) : (
          <View style={styles.list}>
            {themeTopics.map((tp) => (
              <TopicRow
                key={tp.slug}
                name={tp.name}
                count={tp.storyCount7d}
                following={isF("topic", tp.slug)}
                onFollow={() => flip("topic", tp.slug)}
                onOpen={() => nav.router.push({ pathname: "/topic/[slug]", params: { slug: tp.slug } })}
              />
            ))}
          </View>
        )
      ) : null}

      {seg === "sources" ? (
        sources.isLoading ? (
          <SkeletonList count={4} />
        ) : (
          <View style={styles.list}>
            {(sources.data?.items ?? []).map((s) => (
              <SourceRow
                key={s.id}
                s={s}
                following={isF("source", s.id)}
                onFollow={() => flip("source", s.id)}
                onOpen={() => nav.router.push({ pathname: "/source/[id]", params: { id: s.id } })}
              />
            ))}
          </View>
        )
      ) : null}
    </Screen>
  );
}

function TopicRow({
  name,
  count,
  following,
  onFollow,
  onOpen,
}: {
  name: string;
  count: number | null;
  following: boolean;
  onFollow: () => void;
  onOpen: () => void;
}) {
  const t = useT();
  return (
    <View style={styles.row}>
      <PressableScale
        accessibilityRole="link"
        accessibilityLabel={name}
        onPress={onOpen}
        style={styles.rowMain}
      >
        <AppText variant="label">{name}</AppText>
        {count ? (
          <AppText variant="caption" color="text3">
            {`${count}`}
          </AppText>
        ) : null}
      </PressableScale>
      <Chip
        variant="follow"
        label={following ? t("action.following") : t("action.follow")}
        selected={following}
        onPress={onFollow}
      />
    </View>
  );
}

function SourceRow({
  s,
  following,
  onFollow,
  onOpen,
}: {
  s: PublicSource;
  following: boolean;
  onFollow: () => void;
  onOpen: () => void;
}) {
  const t = useT();
  return (
    <View style={styles.row}>
      <PressableScale
        accessibilityRole="link"
        accessibilityLabel={s.name}
        onPress={onOpen}
        style={styles.rowMain}
      >
        <SourceBadge source={s} size={32} />
        <AppText variant="caption" color="text3">
          {t(`discover.sourceKind.${s.kind in KINDS ? s.kind : "other"}` as FKey)}
        </AppText>
      </PressableScale>
      <Chip
        variant="follow"
        label={following ? t("action.following") : t("action.follow")}
        selected={following}
        onPress={onFollow}
      />
    </View>
  );
}
const KINDS: Record<string, true> = {
  newspaper: true,
  agency: true,
  broadcaster: true,
  portal: true,
  official: true,
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: 12 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  list: { gap: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  rowMain: { flex: 1, gap: 2, justifyContent: "center", minHeight: 48 },
  mine: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14 },
});
