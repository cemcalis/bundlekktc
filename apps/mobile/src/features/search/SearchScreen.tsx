import { CATEGORIES, type SearchResponse } from "@ada/shared";
import { useQuery } from "@tanstack/react-query";
import type { Href } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import {
  AppText,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  PressableScale,
  Screen,
  ScreenHeader,
  SectionHeader,
  SkeletonList,
  SourceBadge,
  StoryCard,
  useGutter,
} from "@/components";
import { api, track, useHomeFeed, usePrefs, useSuggest, useTopics } from "@/data";
import { useBookmarks } from "@/features/common/bookmark";
import { FKEYS } from "@/features/common/keys";
import { useNav } from "@/features/common/nav";
import { type FKey, useT } from "@/features/strings";
import { categoryLabel } from "@/lib/categories";
import { readJson, writeJson } from "@/lib/storage";
import { useTheme } from "@/theme";

type Type = "all" | "stories" | "sources" | "topics";

function useDebounced<T>(v: T, ms: number): T {
  const [x, setX] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setX(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return x;
}

/** Ara: typeahead, recents, trending, type + category filters, grouped results. */
export default function SearchScreen() {
  const t = useT();
  const { colors, radii, text } = useTheme();
  const gutter = useGutter();
  const nav = useNav();
  const { prefs } = usePrefs();
  const bookmarks = useBookmarks();
  const [q, setQ] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [type, setType] = useState<Type>("all");
  const [category, setCategory] = useState<string | null>(null);
  const [recents, setRecents] = useState<string[]>([]);
  const debounced = useDebounced(q, 220);
  const suggest = useSuggest(debounced);
  const topics = useTopics();
  const home = useHomeFeed({ region: prefs.region, district: prefs.district ?? undefined });

  useEffect(() => {
    readJson<string[]>(FKEYS.recents, []).then(setRecents);
  }, []);

  const results = useQuery<SearchResponse>({
    queryKey: ["f-search", submitted, type, category, prefs.region],
    enabled: submitted.length >= 2,
    meta: { persist: false },
    staleTime: 30_000,
    queryFn: ({ signal }) =>
      api.search(
        { q: submitted, type, category: (category ?? undefined) as never, region: prefs.region },
        { signal },
      ),
  });

  const run = (term: string) => {
    const v = term.trim();
    if (v.length < 2) return;
    setQ(v);
    setSubmitted(v);
    track("search", { len: v.length, type });
    const next = [v, ...recents.filter((r) => r.toLowerCase() !== v.toLowerCase())].slice(0, 8);
    setRecents(next);
    void writeJson(FKEYS.recents, next);
  };
  const typing = q.trim().length >= 2 && q.trim() !== submitted;
  const popular = useMemo(() => {
    const s = home.data?.sections.find((x) => x.type === "popular");
    return s && "stories" in s ? s.stories.slice(0, 4) : [];
  }, [home.data]);
  const lang = t.locale === "tr" ? "tr" : "en";
  const typeItems: { key: Type; label: string }[] = (["all", "stories", "sources", "topics"] as const).map(
    (k) => ({
      key: k,
      label: t(`search.type.${k}` as FKey),
    }),
  );

  const r = results.data;
  const total = r
    ? r.stories.length + r.articles.length + r.sources.length + r.topics.length + r.authors.length
    : 0;

  return (
    <Screen glassTitle={t("tab.ara")}>
      <ScreenHeader title={t("tab.ara")} />
      <View
        style={[
          styles.field,
          { backgroundColor: colors.surface, borderColor: colors.borderStrong, borderRadius: radii.pill },
        ]}
      >
        <Icon name="Search" size={20} color="text3" />
        <TextInput
          value={q}
          onChangeText={(v) => {
            setQ(v);
            if (v.trim().length < 2) setSubmitted("");
          }}
          onSubmitEditing={() => run(q)}
          placeholder={t("search.placeholder")}
          placeholderTextColor={colors.text3}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel={t("search.placeholder")}
          style={[text("body"), styles.input, { color: colors.text1 }]}
        />
        {q ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("search.clearField")}
            onPress={() => {
              setQ("");
              setSubmitted("");
            }}
            style={styles.clear}
          >
            <Icon name="X" size={18} color="text3" />
          </PressableScale>
        ) : null}
      </View>

      {typing && suggest.data && suggest.data.suggestions.length > 0 ? (
        <View accessibilityRole="list">
          {suggest.data.suggestions.map((s) => (
            <PressableScale
              key={`${s.kind}-${s.text}`}
              accessibilityRole="button"
              accessibilityLabel={s.text}
              onPress={() => run(s.text)}
              style={styles.sugRow}
            >
              <Icon name="Search" size={16} color="text3" />
              <AppText variant="body" style={styles.flex} numberOfLines={1}>
                {s.text}
              </AppText>
              {s.kind !== "query" ? (
                <AppText variant="caption" color="text3">
                  {t(`search.suggestion.${s.kind === "story" ? "topic" : s.kind}` as FKey)}
                </AppText>
              ) : null}
            </PressableScale>
          ))}
        </View>
      ) : null}

      {submitted ? (
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
            style={{ marginHorizontal: -gutter }}
          >
            <View style={{ width: gutter - 8 }} />
            {typeItems.map((i) => (
              <Chip
                key={i.key}
                variant="filter"
                label={i.label}
                selected={type === i.key}
                onPress={() => setType(i.key)}
              />
            ))}
            <View style={styles.sep} />
            <Chip
              variant="filter"
              label={t("search.allCategories")}
              selected={category === null}
              onPress={() => setCategory(null)}
            />
            {CATEGORIES.map((c) => (
              <Chip
                key={c.slug}
                variant="filter"
                label={categoryLabel(c.slug, t.locale)}
                selected={category === c.slug}
                onPress={() => setCategory(c.slug)}
              />
            ))}
            <View style={{ width: gutter }} />
          </ScrollView>
          {results.isLoading ? (
            <SkeletonList count={3} />
          ) : results.isError ? (
            <ErrorState onAction={() => void results.refetch()} />
          ) : r && total === 0 ? (
            <EmptyState
              title={t("state.noResults", { query: submitted })}
              body={t("search.noResultsHint")}
              actionLabel={t("search.askInstead")}
              onAction={() => nav.router.push({ pathname: "/ask", params: { q: submitted } })}
            />
          ) : r ? (
            <View style={styles.results} accessibilityLiveRegion="polite">
              <AppText variant="caption" color="text3">
                {t("search.resultsCount", { count: total })}
              </AppText>
              {r.topics.length > 0 ? (
                <View style={styles.chipsWrap}>
                  {r.topics.slice(0, 8).map((tp) => (
                    <Chip
                      key={tp.slug}
                      label={tp.name}
                      icon="MapPinned"
                      onPress={() =>
                        nav.router.push({ pathname: "/topic/[slug]", params: { slug: tp.slug } })
                      }
                    />
                  ))}
                </View>
              ) : null}
              {r.authors.length > 0 ? (
                <View>
                  <SectionHeader title={t("search.type.authors")} />
                  {r.authors.map((a) => (
                    <PressableScale
                      key={a.key}
                      accessibilityRole="link"
                      accessibilityLabel={a.name}
                      // route types are regenerated by `expo start`; the cast keeps typecheck independent of that step
                      onPress={() => nav.router.push(`/author/${a.key}` as Href)}
                      style={styles.srcRow}
                    >
                      <AppText variant="label">{a.name}</AppText>
                      <Icon name="ChevronRight" size={18} color="text3" directional />
                    </PressableScale>
                  ))}
                </View>
              ) : null}
              {r.sources.length > 0 ? (
                <View>
                  <SectionHeader title={t("search.sectionSources")} />
                  {r.sources.slice(0, 5).map((s) => (
                    <PressableScale
                      key={s.id}
                      accessibilityRole="link"
                      accessibilityLabel={s.name}
                      onPress={() => nav.router.push({ pathname: "/source/[id]", params: { id: s.id } })}
                      style={styles.srcRow}
                    >
                      <SourceBadge source={s} size={32} />
                      <Icon name="ChevronRight" size={18} color="text3" directional />
                    </PressableScale>
                  ))}
                </View>
              ) : null}
              {r.stories.length > 0 ? (
                <View>
                  <SectionHeader title={t("search.sectionStories")} />
                  {r.stories.map((s) => (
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
              ) : null}
              {r.articles.length > 0 && type !== "stories" ? (
                <View style={styles.gap}>
                  {r.articles.slice(0, 8).map((a) => (
                    <PressableScale
                      key={a.id}
                      accessibilityRole="link"
                      accessibilityLabel={`${a.headline.text}. ${a.source.name}`}
                      onPress={() => nav.article(a)}
                      style={styles.artRow}
                    >
                      <SourceBadge source={a.source} />
                      <AppText variant="cardCompact" numberOfLines={3}>
                        {a.headline.text}
                      </AppText>
                    </PressableScale>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </>
      ) : (
        <View style={styles.gap}>
          {recents.length > 0 ? (
            <View>
              <SectionHeader
                title={t("search.recents")}
                actionLabel={t("search.clearRecents")}
                onAction={() => {
                  setRecents([]);
                  void writeJson(FKEYS.recents, []);
                }}
              />
              <View style={styles.chipsWrap}>
                {recents.map((rc) => (
                  <Chip key={rc} label={rc} icon="Clock" onPress={() => run(rc)} />
                ))}
              </View>
            </View>
          ) : null}
          {topics.data && topics.data.items.length > 0 ? (
            <View style={styles.sectionGap}>
              <SectionHeader title={t("search.trending")} />
              <View style={styles.chipsWrap}>
                {topics.data.items.slice(0, 10).map((tp) => (
                  <Chip key={tp.slug} label={tp.name} onPress={() => run(tp.name)} />
                ))}
              </View>
            </View>
          ) : null}
          {popular.length > 0 ? (
            <View>
              <SectionHeader title={t("search.popular")} />
              {popular.map((s, i) => (
                <StoryCard key={s.id} story={s} variant="row" rank={i + 1} onPress={nav.story} />
              ))}
            </View>
          ) : null}
          <Button
            variant="secondary"
            icon="Sparkles"
            label={t("search.askInstead")}
            onPress={() => nav.router.push("/ask")}
          />
        </View>
      )}
      <View style={{ height: lang ? 0 : 0 }} />
    </Screen>
  );
}

const SEP = "rgba(128,128,128,0.4)"; // ada-allow-color
const styles = StyleSheet.create({
  flex: { flex: 1 },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    minHeight: 48,
    borderWidth: 1,
  },
  input: { flex: 1, paddingVertical: 10 },
  clear: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  sugRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48 },
  chips: { gap: 8, alignItems: "center", paddingVertical: 4 },
  sep: { width: 1, height: 20, backgroundColor: SEP, marginHorizontal: 4 },
  chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  sectionGap: { gap: 12 },
  results: { gap: 12 },
  srcRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 52 },
  artRow: { gap: 6, paddingVertical: 6 },
  gap: { gap: 16 },
});
