import { FlatList, StyleSheet, View } from "react-native";
import { AppText, EmptyState, ScreenTopBar, StoryCard, useGutter } from "@/components";
import { useSaved } from "@/data";
import { useBookmarks } from "@/features/common/bookmark";
import { useNav } from "@/features/common/nav";
import { useT } from "@/features/strings";
import { useTheme } from "@/theme";

/** Kaydedilenler: stored in SQLite, so the list (and the snippets) open offline. */
export default function SavedScreen() {
  const t = useT();
  const { colors } = useTheme();
  const gutter = useGutter();
  const nav = useNav();
  const saved = useSaved();
  const bookmarks = useBookmarks();
  const items = saved.data ?? [];
  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar title={t("library.savedTitle")} onBack={nav.back} />
      <FlatList
        data={items}
        keyExtractor={(s) => s.shortId}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 48, gap: 12, flexGrow: 1 }}
        ListHeaderComponent={
          <View>
            {items.length > 0 ? (
              <AppText variant="caption" color="text3" style={styles.count}>
                {`${t("library.savedCount", { count: items.length })} · ${t("library.offlineBadge")}`}
              </AppText>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            title={t("library.savedEmpty")}
            body={t("library.savedEmptyHint")}
            actionLabel={t("f.goHome")}
            onAction={() => nav.router.replace("/")}
          />
        }
        renderItem={({ item }) => (
          <StoryCard
            story={item.card}
            variant="compact"
            onPress={nav.story}
            bookmarked
            onToggleBookmark={bookmarks.onToggle}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 }, count: { paddingBottom: 8 } });
