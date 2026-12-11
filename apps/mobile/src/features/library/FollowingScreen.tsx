import { DISTRICTS, placeName } from "@ada/shared";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  ScreenTopBar,
  SectionHeader,
  SkeletonList,
  StoryCard,
  useGutter,
} from "@/components";
import { useDeviceState, useFollows, useSources, useStoryList, useToggleFollow, useTopics } from "@/data";
import { useBookmarks } from "@/features/common/bookmark";
import { useNav } from "@/features/common/nav";
import { useT } from "@/features/strings";
import { categoryLabel } from "@/lib/categories";
import { useTheme } from "@/theme";

/** Takip (Ada'm): what you follow plus a personal feed built from it. */
export default function FollowingScreen() {
  const t = useT();
  const { colors } = useTheme();
  const gutter = useGutter();
  const nav = useNav();
  const bookmarks = useBookmarks();
  const { hasDevice } = useDeviceState();
  const follows = useFollows().data ?? [];
  const toggle = useToggleFollow();
  const sources = useSources().data?.items ?? [];
  const topics = useTopics().data?.items ?? [];
  const forYou = useStoryList({ kind: "forYou" }, {}, { enabled: hasDevice && follows.length > 0 });

  const label = (kind: string, ref: string) => {
    if (kind === "source") return sources.find((s) => s.id === ref)?.name ?? ref;
    if (kind === "topic") return topics.find((x) => x.slug === ref)?.name ?? ref;
    if (kind === "district") {
      const d = DISTRICTS.find((x) => x.id === ref);
      return d ? placeName(t.locale, d) : ref;
    }
    return categoryLabel(ref, t.locale);
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar title={t("following.title")} onBack={nav.back} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 48, gap: 16 }}>
        {follows.length === 0 ? (
          <EmptyState
            title={t("following.empty")}
            body=""
            actionLabel={t("following.explore")}
            onAction={() => nav.router.replace("/(tabs)/kesfet")}
          />
        ) : (
          <>
            <View style={styles.wrap}>
              {follows.map((f) => (
                <Chip
                  key={`${f.kind}-${f.ref}`}
                  variant="follow"
                  selected
                  label={label(f.kind, f.ref)}
                  onPress={() => toggle.mutate({ kind: f.kind, ref: f.ref, follow: false })}
                  accessibilityLabel={`${label(f.kind, f.ref)}. ${t("action.following")}`}
                />
              ))}
            </View>
            <SectionHeader title={t("following.forYou")} />
            {forYou.isLoading ? (
              <SkeletonList count={2} />
            ) : forYou.isError ? (
              <ErrorState onAction={() => void forYou.refetch()} />
            ) : (forYou.data?.stories.length ?? 0) === 0 ? (
              <AppText variant="bodySm" color="text3">
                {t("following.forYouEmpty")}
              </AppText>
            ) : (
              <View style={styles.list}>
                {forYou.data?.stories.slice(0, 20).map((s) => (
                  <StoryCard
                    key={s.id}
                    story={s}
                    variant="compact"
                    onPress={nav.story}
                    onToggleBookmark={bookmarks.onToggle}
                    bookmarked={bookmarks.ids.has(s.shortId)}
                  />
                ))}
              </View>
            )}
            <Button
              variant="ghost"
              label={t("following.explore")}
              onPress={() => nav.router.replace("/(tabs)/kesfet")}
            />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  list: { gap: 12 },
});
