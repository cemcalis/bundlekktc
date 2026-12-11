import type { ArticleCard, StoryCard as StoryCardData } from "@ada/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import {
  AppText,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  PressableScale,
  ScreenTopBar,
  SkeletonList,
  SourceBadge,
  StoryCard,
  useGutter,
  useToast,
} from "@/components";
import {
  api,
  useFollows,
  useMutes,
  useSources,
  useStoryList,
  useToggleFollow,
  useToggleMute,
  useTopics,
} from "@/data";
import { useBookmarks } from "@/features/common/bookmark";
import { useNav } from "@/features/common/nav";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

type Kind = "topic" | "district" | "source" | "author";

/** Hub page for a topic, district, source or author with a follow chip and an infinite list. */
export default function HubScreen({ kind }: { kind: Kind }) {
  const params = useLocalSearchParams<{ slug?: string; id?: string; key?: string }>();
  const key = (kind === "topic" ? params.slug : kind === "author" ? params.key : params.id) ?? "";
  const byArticle = kind === "source" || kind === "author";
  const t = useT();
  const { colors } = useTheme();
  const gutter = useGutter();
  const nav = useNav();
  const bookmarks = useBookmarks();
  const follows = useFollows().data ?? [];
  const toggle = useToggleFollow();
  const mutes = useMutes().data ?? [];
  const toggleMute = useToggleMute();
  const toast = useToast();
  const topics = useTopics();
  const sources = useSources();
  const stories = useStoryList(
    byArticle
      ? { kind: "latest" }
      : kind === "topic"
        ? { kind: "topic", slug: key }
        : { kind: "district", id: key },
    {},
    { enabled: !byArticle },
  );
  const articles = useInfiniteQuery({
    queryKey: ["f-source-articles", kind, key],
    enabled: byArticle,
    initialPageParam: undefined as string | undefined,
    meta: { persist: false },
    queryFn: async ({ pageParam }) => {
      if (kind !== "author")
        return { ...(await api.sourceArticles(key, { cursor: pageParam })), authorName: null };
      const r = await api.author(key, { cursor: pageParam });
      return { ...r.listing, authorName: r.author.name as string | null };
    },
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });

  const title = useMemo(() => {
    if (kind === "topic") return topics.data?.items.find((x) => x.slug === key)?.name ?? key;
    if (kind === "source") return sources.data?.items.find((x) => x.id === key)?.name ?? key;
    if (kind === "author") return articles.data?.pages[0]?.authorName ?? key.replaceAll("-", " ");
    return key;
  }, [kind, key, topics.data, sources.data, articles.data]);
  const following = follows.some((f) => f.kind === kind && f.ref === key);
  const muted = mutes.some((m) => m.kind === kind && m.ref === key);
  const canMute = kind === "author" || kind === "source";
  const list = byArticle ? articles : stories;
  const items: (StoryCardData | ArticleCard)[] = byArticle
    ? (articles.data?.pages.flatMap((p) => p.items) ?? [])
    : (stories.data?.stories ?? []);

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar
        title={title}
        onBack={nav.back}
        trailing={
          <Chip
            variant="follow"
            label={following ? t("action.following") : t("action.follow")}
            selected={following}
            onPress={() => toggle.mutate({ kind, ref: key, follow: !following })}
          />
        }
      />
      <FlatList
        data={items}
        keyExtractor={(x) => x.id}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 48, gap: 12 }}
        onEndReached={() => list.hasNextPage && !list.isFetchingNextPage && void list.fetchNextPage()}
        ListHeaderComponent={
          <View style={styles.headWrap}>
            <AppText variant="h1" accessibilityRole="header" style={styles.title}>
              {title}
            </AppText>
            {canMute ? (
              <PressableScale
                accessibilityRole="switch"
                accessibilityState={{ checked: muted }}
                haptic="tap"
                onPress={() => {
                  toggleMute.mutate({ kind: kind as "author" | "source", ref: key, mute: !muted });
                  toast.show({ message: muted ? t("story.unmuted") : t("story.muted") });
                }}
                style={styles.mute}
              >
                <Icon name={muted ? "Eye" : "EyeOff"} size={18} color={muted ? "brand" : colors.text2} />
                <AppText variant="label" color={muted ? "brand" : "text2"} style={styles.flex}>
                  {t(
                    `discover.${muted ? "unmute" : "mute"}${kind === "author" ? "Author" : "Source"}` as const,
                  )}
                </AppText>
              </PressableScale>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          list.isLoading ? (
            <SkeletonList count={3} />
          ) : list.isError ? (
            <ErrorState onAction={() => void list.refetch()} />
          ) : (
            <EmptyState body={t("discover.hubEmpty")} />
          )
        }
        renderItem={({ item }) =>
          "headline" in item && "sourceCount" in item ? (
            <StoryCard
              story={item as StoryCardData}
              variant="compact"
              onPress={nav.story}
              onToggleBookmark={bookmarks.onToggle}
              bookmarked={bookmarks.ids.has(item.shortId)}
            />
          ) : (
            <PressableScale
              accessibilityRole="link"
              accessibilityLabel={(item as ArticleCard).headline.text}
              onPress={() => nav.article(item)}
              style={styles.art}
            >
              <SourceBadge source={(item as ArticleCard).source} />
              <AppText variant="cardCompact" numberOfLines={3}>
                {(item as ArticleCard).headline.text}
              </AppText>
              <AppText variant="caption" color="text3">
                {t.relative((item as ArticleCard).publishedAt)}
              </AppText>
            </PressableScale>
          )
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headWrap: { gap: 8, paddingBottom: 8 },
  title: { paddingVertical: 8 },
  mute: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  art: { gap: 6, paddingVertical: 8 },
});
