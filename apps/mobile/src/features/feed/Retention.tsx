import type { StoryCard as StoryCardData } from "@ada/shared";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Icon, type IconName, PressableScale, SectionHeader, StoryCard } from "@/components";
import { useHistory, useSaved } from "@/data";
import { useBookmarks } from "@/features/common/bookmark";
import { useNav } from "@/features/common/nav";
import { kisaHref } from "@/features/reader/href";
import { useST } from "@/features/settings/senior-strings";
import { useTheme } from "@/theme";
import { briefProgress, continueList, dailyBrief, forYouPicks } from "./brief-math";

/** "Bugün": calm progress through today's top stories ("3 haber kaldı"). No streaks, no red badges. */
export function TodayCard({ lists }: { lists: StoryCardData[][] }) {
  const st = useST();
  const nav = useNav();
  const openId = (ref: string) => nav.router.push({ pathname: "/story/[ref]", params: { ref } });
  const { colors, radii } = useTheme();
  const history = useHistory().data;
  const brief = useMemo(() => dailyBrief(lists), [lists]);
  const p = useMemo(
    () =>
      briefProgress(
        brief,
        (history ?? []).map((h) => ({ shortId: h.shortId, at: h.at })),
      ),
    [brief, history],
  );
  if (brief.length < 3) return null;
  const done = p.remaining === 0;
  const label = done ? st("ret.todayDone") : st("ret.todayLeft", { count: p.remaining });
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${st("ret.today")}: ${label}`}
      disabled={done || !p.nextId}
      onPress={() => p.nextId && openId(p.nextId)}
      style={[styles.today, { backgroundColor: colors.brandSoft, borderRadius: radii.xl }]}
    >
      <View style={styles.todayRow}>
        <Icon name={done ? "Check" : "Newspaper"} size={22} color="brandSoftText" />
        <View style={styles.flex}>
          <AppText variant="label" color="brandSoftText">
            {st("ret.today")}
          </AppText>
          <AppText variant="body" color="brandSoftText" accessibilityLiveRegion="polite">
            {label}
          </AppText>
        </View>
        {done ? null : <Icon name="ChevronRight" size={20} color="brandSoftText" directional />}
      </View>
      <View style={[styles.track, { backgroundColor: colors.surface }]} accessibilityElementsHidden>
        <View style={[styles.fill, { backgroundColor: colors.brand, flex: p.ratio }]} />
        <View style={{ flex: 1 - p.ratio }} />
      </View>
    </PressableScale>
  );
}

/** "Okumaya devam et": the stories you opened recently, plus a gentle read-later reminder. */
export function ContinueShelf() {
  const st = useST();
  const nav = useNav();
  const openId = (ref: string) => nav.router.push({ pathname: "/story/[ref]", params: { ref } });
  const { colors, radii } = useTheme();
  const history = useHistory().data;
  const saved = useSaved().data;
  const items = useMemo(() => continueList(history ?? []), [history]);
  const savedCount = saved?.length ?? 0;
  if (items.length === 0 && savedCount === 0) return null;
  return (
    <View style={styles.shelf}>
      {items.length > 0 ? (
        <>
          <SectionHeader title={st("ret.continue")} />
          {items.map((h) => (
            <PressableScale
              key={h.shortId}
              accessibilityRole="button"
              accessibilityLabel={h.headline}
              onPress={() => openId(h.shortId)}
              style={[
                styles.line,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
              ]}
            >
              <Icon name="Bookmark" size={18} color="text3" />
              <AppText variant="bodySm" numberOfLines={2} style={styles.flex}>
                {h.headline}
              </AppText>
              <Icon name="ChevronRight" size={18} color={colors.text3} directional />
            </PressableScale>
          ))}
        </>
      ) : null}
      {savedCount > 0 ? (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={st("ret.remindBody", { count: savedCount })}
          onPress={() => nav.router.push("/saved")}
          style={styles.remind}
        >
          <Icon name="Bookmark" size={16} color="brand" />
          <AppText variant="labelSm" color="brand" style={styles.flex}>
            {st("ret.remindBody", { count: savedCount })}
          </AppText>
        </PressableScale>
      ) : null}
    </View>
  );
}

/** "Seni ilgilendirebilir": picks from the personal feed that are not already on screen. */
export function ForYouShelf({ personal, visible }: { personal: StoryCardData[]; visible: StoryCardData[] }) {
  const st = useST();
  const nav = useNav();
  const bookmarks = useBookmarks();
  const picks = useMemo(() => forYouPicks(personal, visible), [personal, visible]);
  if (picks.length === 0) return null;
  return (
    <View style={styles.shelf}>
      <SectionHeader title={st("ret.forYou")} />
      <AppText variant="caption" color="text3">
        {st("ret.forYouSub")}
      </AppText>
      {picks.map((s) => (
        <StoryCard
          key={s.id}
          story={s}
          variant="row"
          onPress={nav.story}
          onToggleBookmark={bookmarks.onToggle}
          bookmarked={bookmarks.ids.has(s.shortId)}
        />
      ))}
    </View>
  );
}

/** End of the feed: "Hepsini gördünüz" with three calm next steps (games, Rehber, Kısa). */
export function CaughtUp() {
  const st = useST();
  const nav = useNav();
  const { colors, radii } = useTheme();
  const actions: { icon: IconName; label: string; go: () => void }[] = [
    { icon: "Trophy", label: st("ret.games"), go: () => nav.router.push("/games") },
    { icon: "MapPinned", label: st("ret.rehber"), go: () => nav.router.push("/(tabs)/rehber") },
    { icon: "Zap", label: st("ret.kisa"), go: () => nav.router.push(kisaHref()) },
  ];
  return (
    <View style={styles.caught}>
      <Icon name="Check" size={28} color="brand" />
      <AppText variant="h2" accessibilityRole="header" style={styles.center}>
        {st("ret.caught")}
      </AppText>
      <AppText variant="body" color="text2" style={styles.center}>
        {st("ret.caughtBody")}
      </AppText>
      {actions.map((a) => (
        <PressableScale
          key={a.label}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          onPress={a.go}
          style={[
            styles.action,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
          ]}
        >
          <Icon name={a.icon} size={22} color="brand" />
          <AppText variant="label" style={styles.flex}>
            {a.label}
          </AppText>
          <Icon name="ChevronRight" size={18} color={colors.text3} directional />
        </PressableScale>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  today: { padding: 14, gap: 10 },
  todayRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  track: { height: 6, borderRadius: 3, overflow: "hidden", flexDirection: "row" },
  fill: { height: 6, borderRadius: 3 },
  shelf: { gap: 8, paddingTop: 4 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1 },
  remind: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  caught: { alignItems: "stretch", gap: 12, paddingVertical: 28 },
  action: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderWidth: 1 },
});
