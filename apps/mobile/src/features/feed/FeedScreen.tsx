import { brand, CATEGORIES, DISTRICTS, type StoryCard as StoryCardData, placeName } from "@ada/shared";
import type { FlashListRef } from "@shopify/flash-list";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Banner,
  BlurSource,
  EmptyState,
  ErrorState,
  GlassHeader,
  Icon,
  OfflineBanner,
  PressableScale,
  Screen,
  SectionHeader,
  SkeletonList,
  StaleBanner,
  StoryCard,
  StoryList,
  Tabs,
  useGutter,
} from "@/components";
import { LogoLockup } from "@/components/brand";
import {
  track,
  useDeviceState,
  useFollows,
  useHomeFeed,
  useIsOnline,
  usePrefs,
  useRefetchOnReconnect,
  useStoryList,
  useTopics,
} from "@/data";
import { BriefingCard } from "@/features/briefing/BriefingCard";
import { usePT } from "@/features/catalog/strings";
import { useBookmarks } from "@/features/common/bookmark";
import { refOf, useNav } from "@/features/common/nav";
import { OfflineDownloadsBanner } from "@/features/offline/OfflineDownloadsBanner";
import { ForYouEmpty } from "@/features/personalization/ForYouEmpty";
import { MyAdaPanel } from "@/features/personalization/MyAdaPanel";
import { PushPrompt } from "@/features/personalization/PushPrompt";
import { useST } from "@/features/settings/senior-strings";
import { setReadingList } from "@/features/story/reading-list";
import { useT } from "@/features/strings";
import { categoryLabel } from "@/lib/categories";
import { readJson, writeJson } from "@/lib/storage";
import { useTheme } from "@/theme";
import { BreakingRibbon } from "./BreakingRibbon";
import { FeedControls } from "./FeedControls";
import { useFrozenList } from "./frozen";
import { Highlights } from "./Highlights";
import {
  buildHomeTabs,
  isTopicKey,
  LAST_TAB_KEY,
  resolveTab,
  TAB_ALL,
  TAB_FOR_YOU,
  TAB_HOME,
  TAB_MY_ADA,
  topicSlug,
} from "./home-tabs";
import { labelFor } from "./labels";
import { useMostRead } from "./most-read";
import { NewPill } from "./NewPill";
import { usePrefetchAhead } from "./prefetch";
import { RegionSheet } from "./RegionSheet";
import { CaughtUp, ContinueShelf, ForYouShelf, TodayCard } from "./Retention";
import { recallOffset, rememberOffset } from "./scroll-memory";
import { useSponsoredSlot, withSponsored } from "./sponsored";
import { useRH } from "./strings";
import { TopicDrawer } from "./TopicDrawer";
import { WidgetsStrip } from "./WidgetsStrip";

/** Akış: breaking ribbon, highlights, digest, widgets, popular and an infinite FlashList of Story cards. */
const TOPICS_KEY = "__topics";

export default function FeedScreen() {
  const t = useT();
  const st = useST();
  const pt = usePT();
  const rh = useRH();
  const { colors, isSenior } = useTheme();
  const gutter = useGutter();
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const nav = useNav();
  const online = useIsOnline();
  const { prefs } = usePrefs();
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState(() => (tabParam === "foryou" || tabParam === "myada" ? tabParam : "home"));
  const [regionOpen, setRegionOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const listRef = useRef<FlashListRef<StoryCardData>>(null);
  const bookmarks = useBookmarks();

  const scope = useMemo(
    () => ({ region: prefs.region, district: prefs.district ?? undefined }),
    [prefs.region, prefs.district],
  );
  const home = useHomeFeed(scope);
  const sortQuery = useMemo(() => ({ ...scope, sort: prefs.feedSort }), [scope, prefs.feedSort]);
  const listTab = tab === TAB_HOME || tab === TAB_ALL;
  const latest = useStoryList({ kind: "latest" }, sortQuery, { enabled: listTab });
  const { hasDevice } = useDeviceState();
  const follows = useFollows().data;
  const personal = hasDevice && (follows?.length ?? 0) > 0;
  const forYou = useStoryList({ kind: "forYou" }, scope, { enabled: tab === "foryou" && personal });
  // Home shelf "Seni ilgilendirebilir": same query key as the Sana özel tab, so it is fetched once.
  const forYouHome = useStoryList({ kind: "forYou" }, scope, { enabled: tab === "home" && personal });
  const topicTab = isTopicKey(tab);
  const category = useStoryList({ kind: "category", slug: tab }, sortQuery, {
    enabled: !listTab && tab !== TAB_FOR_YOU && tab !== TAB_MY_ADA && !topicTab,
  });
  const topic = useStoryList({ kind: "topic", slug: topicSlug(tab) }, sortQuery, { enabled: topicTab });
  const active = listTab ? latest : tab === TAB_FOR_YOU ? forYou : topicTab ? topic : category;
  const mostRead = useMostRead(listTab);
  useRefetchOnReconnect(() => void home.refetch());

  const sections = home.data?.sections ?? [];
  const pick = (type: string) => {
    const s = sections.find((x) => x.type === type);
    return s && "stories" in s ? s.stories : [];
  };
  const homeLatest = pick("latest");
  const live =
    tab === "home"
      ? active.data?.stories.length
        ? active.data.stories
        : // The home payload is newest-first: it is only a stand-in while the newest-first list loads.
          prefs.feedSort === "latest"
          ? homeLatest
          : []
      : (active.data?.stories ?? []);
  const listDensity = prefs.feedDensity === "list" && !isSenior;

  const { shown, pending, apply } = useFrozenList(live, scrolled, `${tab}:${prefs.feedSort}`);
  const sponsor = useSponsoredSlot(false);
  const stories = useMemo(() => withSponsored(shown, sponsor), [shown, sponsor]);
  const sponsoredId = sponsor?.story.id;
  usePrefetchAhead(shown);

  const loading =
    tab === "home" ? (home.isLoading || active.isLoading) && stories.length === 0 : active.isLoading;
  const failed = tab === "home" ? home.isError && stories.length === 0 : active.isError;
  const refetchAll = useCallback(async () => {
    await Promise.all([tab === "home" ? home.refetch() : null, active.refetch()]);
  }, [tab, home, active]);

  // Restore the remembered offset after a category switch.
  const tabRef = useRef(tab);
  // biome-ignore lint/correctness/useExhaustiveDependencies: restore once per tab/data arrival
  useEffect(() => {
    tabRef.current = tab;
    const y = recallOffset(tab);
    if (y > 0 && stories.length > 0) {
      const id = setTimeout(() => listRef.current?.scrollToOffset({ offset: y, animated: false }), 60);
      return () => clearTimeout(id);
    }
  }, [tab, stories.length > 0]);

  useEffect(() => {
    track("feed_view", { tab, region: prefs.region });
  }, [tab, prefs.region]);

  const onScrollOffset = useCallback((y: number) => {
    rememberOffset(tabRef.current, y);
    setScrolled((prev) => (prev ? y > 40 : y > 240));
  }, []);

  const topicList = useTopics().data?.items;
  const followedTopics = useMemo(() => {
    const names = new Map((topicList ?? []).map((x) => [x.slug, x.name]));
    return (follows ?? [])
      .filter((f) => f.kind === "topic")
      .map((f) => ({ slug: f.ref, name: names.get(f.ref) ?? f.ref }));
  }, [follows, topicList]);
  const tabs = useMemo(() => {
    // Kolay mod: two plain tabs and one "Konular" button (fits one line at 175 % text) instead of a strip that scrolls sideways.
    if (isSenior)
      return [
        { key: TAB_HOME, label: t("tab.akis") },
        { key: TAB_FOR_YOU, label: pt("p.foryou.tab") },
        { key: TOPICS_KEY, label: st("senior.topics") },
      ];
    const strip = buildHomeTabs({
      labels: { home: rh("rh.tab.home"), all: rh("rh.tab.all"), foryou: pt("p.foryou.tab") },
      followedTopics,
      categories: CATEGORIES.map((c) => ({ key: c.slug, label: categoryLabel(c.slug, t.locale) })),
    });
    // "Benim Ada'm" lives in the menu; while it is open it shows as the selected tab.
    return tab === TAB_MY_ADA ? [...strip, { key: TAB_MY_ADA, label: pt("p.myada.tab") }] : strip;
  }, [t, pt, st, rh, isSenior, followedTopics, tab]);

  // Remember the last tab (not in Kolay mod, which has its own two-tab layout) and restore it once the tabs it may
  // point to (followed topics) are known. An explicit ?tab= from another screen always wins.
  const [savedTab, setSavedTab] = useState<string | null | undefined>(undefined);
  const touched = useRef(Boolean(tabParam));
  useEffect(() => {
    void readJson<string | null>(LAST_TAB_KEY, null).then((v) =>
      setSavedTab(typeof v === "string" ? v : null),
    );
  }, []);
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || savedTab === undefined || isSenior) return;
    const waitingForFollows = savedTab !== null && isTopicKey(savedTab) && hasDevice && follows === undefined;
    if (waitingForFollows) return;
    restored.current = true;
    if (!touched.current && savedTab) setTab(resolveTab(savedTab, tabs));
  }, [savedTab, isSenior, hasDevice, follows, tabs]);
  useEffect(() => {
    if (restored.current && !isSenior) void writeJson(LAST_TAB_KEY, tab);
  }, [tab, isSenior]);

  const onTab = useCallback(
    (key: string) => {
      touched.current = true;
      if (key === TOPICS_KEY) nav.router.push("/(tabs)/kesfet");
      else setTab(key);
    },
    [nav],
  );
  /** Opens a story and hands the pager the list it came from (swipe left/right moves through it). */
  const openFrom = useCallback(
    (list: readonly StoryCardData[]) => (s: StoryCardData) => {
      setReadingList(list.filter((x) => x.id !== sponsoredId).map(refOf));
      nav.story(s);
    },
    [nav, sponsoredId],
  );
  const openStory = useMemo(() => openFrom(shown), [openFrom, shown]);
  const labelOf = useCallback(
    (s: StoryCardData) => {
      const k = labelFor(s, mostRead);
      // On "Sana özel" every card is personal: a repeated "Senin için" would be noise.
      return k === "forYou" && tab === TAB_FOR_YOU ? null : k;
    },
    [mostRead, tab],
  );
  const variantFor = useCallback(
    (s: StoryCardData, i: number) =>
      s.id === sponsoredId
        ? ("sponsored" as const)
        : s.flags.breaking
          ? ("breaking" as const)
          : i === 0 && tab !== "home" && !listDensity
            ? ("hero" as const)
            : listDensity
              ? ("compact" as const)
              : ("standard" as const),
    [sponsoredId, tab, listDensity],
  );

  const popular = pick("popular");
  const highlights = pick("highlights");
  const breaking = pick("breaking");
  const isHome = tab === TAB_HOME;
  const isMy = tab === TAB_MY_ADA;
  const openHighlight = useMemo(() => openFrom(highlights), [openFrom, highlights]);
  const openBreaking = useMemo(() => openFrom(breaking), [openFrom, breaking]);
  const openPopular = useMemo(() => openFrom(popular), [openFrom, popular]);
  const regionLabel = prefs.district ? undefined : t(`feed.region.${prefs.region}` as const);
  const districtLabel = prefs.district ?? "";

  const header = (
    <View style={[styles.headerWrap, { paddingTop: insets.top }]}>
      <View style={styles.topRow}>
        {isSenior ? null : (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={rh("rh.menu")}
            haptic="tap"
            onPress={() => setDrawerOpen(true)}
            style={styles.iconBtn}
          >
            <Icon name="Menu" size={24} color="text1" />
          </PressableScale>
        )}
        <View style={styles.flex}>
          <View accessible accessibilityRole="header" accessibilityLabel={brand.name}>
            <LogoLockup height={30} label="" />
          </View>
        </View>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`${t("feed.regionTitle")}: ${regionLabel ?? districtLabel}`}
          haptic="tap"
          onPress={() => setRegionOpen(true)}
          style={[styles.pill, { backgroundColor: colors.brandSoft }]}
        >
          <Icon name="MapPinned" size={16} color="brandSoftText" />
          <AppText variant="labelSm" color="brandSoftText">
            {regionLabel ?? districtName(prefs.district, t.locale)}
          </AppText>
          <Icon name="ChevronDown" size={14} color="brandSoftText" />
        </PressableScale>
      </View>
      {!online ? (
        <OfflineBanner lastUpdated={home.fetchedAt} />
      ) : home.isStale && isHome ? (
        isSenior ? (
          <Banner
            tone="stale"
            message={st("senior.stale")}
            action={{ label: st("senior.refresh"), onPress: () => void home.refetch() }}
          />
        ) : (
          <StaleBanner fetchedAt={home.fetchedAt} onRefresh={() => void home.refetch()} />
        )
      ) : null}
      <OfflineDownloadsBanner />
      {home.data?.electionBanner && isHome ? <Banner tone="info" message={home.data.electionBanner} /> : null}
      <View style={{ marginHorizontal: -gutter }}>
        <Tabs items={tabs} value={tab} onChange={onTab} gutter={gutter} />
      </View>
      {tab === "foryou" ? <PushPrompt /> : null}
      {isHome ? (
        <>
          {/* The lead highlight is the same story: do not show it twice above the fold. */}
          <BreakingRibbon
            stories={breaking.filter((s) => s.id !== highlights[0]?.id)}
            onPress={openBreaking}
          />
          {isSenior ? (
            // Kolay mod: no sideways swiping, so the highlights are two plain big cards in the one-column list.
            <View style={{ gap: 16 }}>
              {highlights.slice(0, 2).map((s) => (
                <StoryCard
                  key={s.id}
                  story={s}
                  variant="hero"
                  onPress={openHighlight}
                  onToggleBookmark={bookmarks.onToggle}
                  bookmarked={bookmarks.ids.has(s.shortId)}
                />
              ))}
            </View>
          ) : (
            <Highlights
              stories={highlights}
              onPress={openHighlight}
              bookmarked={bookmarks.ids}
              onToggleBookmark={bookmarks.onToggle}
            />
          )}
          {/* After the lead stories: news first, the opt-in right where the user has seen the value. */}
          <PushPrompt />
          <TodayCard lists={[highlights, popular, homeLatest]} />
          {isSenior ? null : <WidgetsStrip onPress={() => nav.router.push("/(tabs)/rehber")} />}
          <ContinueShelf />
          <BriefingCard />
          {popular.length > 0 ? (
            <View style={styles.popular}>
              <SectionHeader title={t("feed.popular")} />
              {popular.slice(0, 3).map((s, i) => (
                <StoryCard
                  key={s.id}
                  story={s}
                  variant="row"
                  rank={i + 1}
                  onPress={openPopular}
                  onToggleBookmark={bookmarks.onToggle}
                  bookmarked={bookmarks.ids.has(s.shortId)}
                />
              ))}
            </View>
          ) : null}
          <ForYouShelf
            personal={forYouHome.data?.stories ?? []}
            visible={[...highlights, ...popular, ...stories.slice(0, 8)]}
          />
          {/* The sort control below already says "En yeni": a second heading would repeat it. */}
          {isSenior ? <SectionHeader title={t("feed.latest")} /> : null}
        </>
      ) : null}
      {isSenior || isMy || tab === "foryou" ? null : <FeedControls showSort />}
    </View>
  );

  return (
    <Screen scroll={false} topInset={false}>
      <View style={styles.flex}>
        <BlurSource name="feed">
          {isMy ? (
            <ScrollView
              contentContainerStyle={{ paddingHorizontal: gutter }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {header}
              <View style={{ marginHorizontal: -gutter }}>
                <MyAdaPanel />
              </View>
            </ScrollView>
          ) : (
            <StoryList
              listRef={listRef}
              stories={stories}
              header={header}
              variantFor={variantFor}
              bookmarkedIds={bookmarks.ids}
              onToggleBookmark={bookmarks.onToggle}
              onPressStory={openStory}
              labelFor={labelOf}
              onScrollOffset={onScrollOffset}
              scrollY={scrollY}
              onEndReached={() => {
                if (active.hasNextPage && !active.isFetchingNextPage) void active.fetchNextPage();
              }}
              loadingMore={active.isFetchingNextPage}
              ended={stories.length > 0 && !active.hasNextPage}
              endFooter={<CaughtUp />}
              refreshing={active.isRefetching && !active.isFetchingNextPage && !loading}
              onRefresh={() => void refetchAll()}
              empty={
                loading ? (
                  <SkeletonList />
                ) : tab === "foryou" && !personal ? (
                  <ForYouEmpty />
                ) : failed ? (
                  <ErrorState onAction={() => void refetchAll()} />
                ) : (
                  <EmptyState body={t("feed.emptyCategory")} />
                )
              }
            />
          )}
        </BlurSource>
        <GlassHeader scrollY={scrollY} title={brand.name} blurName="feed" />
        <NewPill
          count={pending}
          top={insets.top + 56}
          onPress={() => {
            apply();
            listRef.current?.scrollToOffset({ offset: 0, animated: true });
          }}
        />
      </View>
      <RegionSheet visible={regionOpen} onClose={() => setRegionOpen(false)} />
      <TopicDrawer
        visible={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onSelectTab={(key) => {
          touched.current = true;
          setTab(key);
        }}
      />
    </Screen>
  );
}

function districtName(id: string | null, locale: string) {
  const d = DISTRICTS.find((x) => x.id === id);
  if (!d) return "";
  return placeName(locale, d);
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headerWrap: { gap: 12, paddingBottom: 12 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 8 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  popular: { gap: 4, paddingTop: 4 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginStart: -10 },
});
