import { useMemo } from "react";
import { ActivityIndicator, RefreshControl, SectionList, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  PressableScale,
  ScreenTopBar,
  Skeleton,
  useGutter,
  useToast,
} from "@/components";
import { useNav } from "@/features/common/nav";
import type { InboxItem } from "@/features/push/client";
import { useInbox, useInboxActions } from "@/features/push/hooks";
import { routeForPayload } from "@/features/push/route";
import { useT } from "@/features/strings";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";

type Section = { key: string; title: string; data: InboxItem[] };

/** Local-day bucket: Bugün / Dün / "2 Aralık". Uses the device clock; the list itself is newest first. */
function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * "Bildirimler": every push the device was eligible for, including those that arrived in quiet hours, over the
 * daily limit or while notifications were off, so nothing is ever lost. Tap opens the story and marks it read.
 */
export default function InboxScreen() {
  const t = useT();
  const { intl } = useI18n();
  const { colors } = useTheme();
  const gutter = useGutter();
  const nav = useNav();
  const toast = useToast();
  const q = useInbox();
  const { markRead, remove } = useInboxActions();
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  const unread = q.data?.pages[0]?.unread ?? 0;

  const sections = useMemo<Section[]>(() => {
    const today = dayKey(new Date().toISOString());
    const yesterday = dayKey(new Date(Date.now() - 86_400_000).toISOString());
    const fmt = new Intl.DateTimeFormat(intl, { day: "numeric", month: "long" });
    const out: Section[] = [];
    for (const it of items) {
      const k = dayKey(it.createdAt);
      let s = out[out.length - 1];
      if (!s || s.key !== k) {
        const title =
          k === today
            ? t("push.inbox.today")
            : k === yesterday
              ? t("push.inbox.yesterday")
              : fmt.format(new Date(it.createdAt));
        s = { key: k, title, data: [] };
        out.push(s);
      }
      s.data.push(it);
    }
    return out;
  }, [items, intl, t]);

  const open = (it: InboxItem) => {
    if (!it.readAt) markRead.mutate(it.id);
    const route = routeForPayload({ path: it.path ?? undefined, shortId: it.shortId ?? undefined });
    if (route) nav.router.push(route as never);
  };
  const note = (it: InboxItem): string | null => {
    if (it.pushed) return null;
    if (it.suppressed === "quiet") return t("push.inbox.quietNote");
    if (it.suppressed === "cap" || it.suppressed === "gap") return t("push.inbox.capNote");
    if (it.suppressed === "no-token") return t("push.inbox.offNote");
    return null;
  };

  const trailing =
    unread > 0 ? (
      <Button variant="ghost" label={t("push.inbox.markAll")} onPress={() => markRead.mutate(undefined)} />
    ) : null;

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar title={t("push.inbox.title")} onBack={nav.back} trailing={trailing} />
      {q.isPending && q.fetchStatus !== "idle" ? (
        <View style={[styles.skeleton, { paddingHorizontal: gutter }]}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={styles.skRow}>
              <Skeleton width="70%" height={16} />
              <Skeleton height={13} />
              <Skeleton width="30%" height={11} />
            </View>
          ))}
        </View>
      ) : q.isError ? (
        <ErrorState
          title={t("push.inbox.loadError")}
          body=""
          actionLabel={t("push.inbox.retry")}
          onAction={() => void q.refetch()}
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(it) => it.id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 48, flexGrow: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={q.isRefetching && !q.isFetchingNextPage}
              onRefresh={() => void q.refetch()}
              tintColor={colors.brand}
            />
          }
          onEndReached={() => q.hasNextPage && !q.isFetchingNextPage && void q.fetchNextPage()}
          onEndReachedThreshold={0.6}
          ListEmptyComponent={
            <EmptyState
              title={t("push.inbox.emptyTitle")}
              body={t("push.inbox.emptyBody")}
              actionLabel={t("push.inbox.emptyAction")}
              onAction={() => nav.router.push("/(tabs)/ben" as never)}
            />
          }
          ListFooterComponent={
            q.isFetchingNextPage ? (
              <ActivityIndicator color={colors.brand} style={styles.footer} />
            ) : items.length > 0 && !q.hasNextPage ? (
              <View style={styles.clear}>
                <Button
                  variant="ghost"
                  label={t("push.inbox.clear")}
                  onPress={() =>
                    remove.mutate(undefined, {
                      onSuccess: () => toast.show({ message: t("push.inbox.cleared") }),
                    })
                  }
                />
              </View>
            ) : undefined
          }
          renderSectionHeader={({ section }) => (
            <AppText variant="label" color="text3" accessibilityRole="header" style={styles.header}>
              {section.title}
            </AppText>
          )}
          ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: colors.border }]} />}
          renderItem={({ item }) => {
            const isUnread = !item.readAt;
            const breaking = item.tier === "breaking";
            const n = note(item);
            return (
              <PressableScale
                accessibilityRole="link"
                accessibilityLabel={`${isUnread ? `${t("push.inbox.unread", { count: 1 })}. ` : ""}${item.title}`}
                onPress={() => open(item)}
                style={styles.row}
              >
                <View
                  style={[
                    styles.badge,
                    { backgroundColor: breaking ? colors.breakingSoft : colors.brandSoft },
                  ]}
                >
                  <Icon
                    name={breaking ? "Zap" : item.tier === "digest" ? "Headphones" : "Bell"}
                    size={20}
                    color={breaking ? "breaking" : "brandSoftText"}
                    fill={breaking}
                  />
                  {isUnread ? (
                    <View
                      style={[
                        styles.dot,
                        {
                          backgroundColor: breaking ? colors.breaking : colors.brand,
                          borderColor: colors.bg,
                        },
                      ]}
                    />
                  ) : null}
                </View>
                <View style={styles.flex}>
                  <AppText variant="cardCompact" color={isUnread ? "text1" : "text2"} numberOfLines={3}>
                    {item.title}
                  </AppText>
                  {item.body ? (
                    <AppText variant="bodySm" color="text2" numberOfLines={2}>
                      {item.body}
                    </AppText>
                  ) : null}
                  <View style={styles.meta}>
                    {breaking ? (
                      <AppText variant="labelSm" color="breaking">
                        {t("push.tier.breaking")}
                      </AppText>
                    ) : null}
                    <AppText variant="caption" color="text3">
                      {t.relative(item.createdAt)}
                    </AppText>
                  </View>
                  {n ? (
                    <AppText variant="caption" color="text3">
                      {n}
                    </AppText>
                  ) : null}
                </View>
              </PressableScale>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 4 },
  actions: { flexDirection: "row", alignItems: "center" },
  header: { paddingTop: 20, paddingBottom: 4 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 16, minHeight: 72 },
  badge: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  dot: { position: "absolute", top: -1, end: -1, width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  meta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  sep: { height: StyleSheet.hairlineWidth, marginStart: 52 },
  skeleton: { paddingTop: 24 },
  skRow: { gap: 8, paddingVertical: 14 },
  clear: { alignItems: "center", paddingTop: 24 },
  footer: { paddingVertical: 24 },
});
