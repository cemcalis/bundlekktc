import type { CatalogPackage } from "@ada/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import {
  AppText,
  Aura,
  Chip,
  EmptyState,
  ErrorState,
  GlassSurface,
  Icon,
  PressableScale,
  Reveal,
  ScreenTopBar,
  SectionHeader,
  Skeleton,
  useGutter,
  useToast,
} from "@/components";
import { useIsOnline } from "@/data";
import { downloadsHref, packageHref } from "@/features/reader/href";
import { categoryLabel } from "@/lib/categories";
import { useTheme } from "@/theme";
import { useBreakpoint } from "@/theme/responsive";
import { useCatalogPackages, useCatalogSearch, useCatalogSources, useFollowPackage } from "./hooks";
import { usePT } from "./strings";
import { PackageCard, PublisherTile, usePackageFollowing } from "./ui";

/** İçerik Mağazası: search, packages rail, category filter and a grid of publisher tiles with +/✓ follow. */
export default function StoreScreen() {
  const t = usePT();
  const router = useRouter();
  const gutter = useGutter();
  const { colors, radii, text } = useTheme();
  const bp = useBreakpoint();
  const online = useIsOnline();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | undefined>();
  const sources = useCatalogSources({ category });
  const packages = useCatalogPackages();
  const search = useCatalogSearch(q);
  const searching = q.trim().length >= 2;
  const cols = bp === "xs" ? 2 : bp === "sm" ? 3 : bp === "md" ? 4 : 5;

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const openSource = (id: string) => router.push({ pathname: "/source/[id]", params: { id } });
  const openPackage = (id: string) => router.push(packageHref(id));

  const grid = (items: NonNullable<typeof sources.data>["items"]) => (
    <View style={styles.grid}>
      {items.map((s, i) => (
        <View key={s.id} style={{ width: `${100 / cols}%`, padding: 5 }}>
          <PublisherTile
            source={s}
            onOpen={() => openSource(s.id)}
            enter={{ scope: "store-tiles", index: i }}
          />
        </View>
      ))}
    </View>
  );

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <Aura />
      <ScreenTopBar
        onBack={back}
        trailing={
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("p.store.downloads")}
            haptic="tap"
            onPress={() => router.push(downloadsHref())}
            style={styles.iconBtn}
          >
            <Icon name="Download" size={22} />
          </PressableScale>
        }
      />
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 48, gap: 20 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.intro}>
          <AppText variant="display" accessibilityRole="header">
            {t("p.store.title")}
          </AppText>
          <AppText variant="body" color="text2">
            {t("p.store.subtitle")}
          </AppText>
        </View>
        <GlassSurface radius={radii.pill} style={styles.search}>
          <Icon name="Search" size={18} color="text3" />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={t("p.store.search")}
            placeholderTextColor={colors.text3}
            accessibilityLabel={t("p.store.search")}
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.input, text("body"), { color: colors.text1 }]}
          />
          {q ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t("p.common.clear")}
              onPress={() => setQ("")}
              hitSlop={10}
            >
              <Icon name="X" size={18} color="text3" />
            </PressableScale>
          ) : null}
        </GlassSurface>

        {searching ? (
          <SearchResults
            loading={search.isLoading}
            error={search.isError}
            data={search.data}
            onRetry={() => void search.refetch()}
            openPackage={openPackage}
            openTopic={(slug) => router.push({ pathname: "/topic/[slug]", params: { slug } })}
            grid={grid}
          />
        ) : (
          <>
            <View style={styles.sec}>
              <SectionHeader title={t("p.store.packages")} />
              <Reveal ready={!packages.isLoading} skeleton={<Skeleton height={190} />}>
                {packages.data ? <PackageRail items={packages.data.items} openPackage={openPackage} /> : null}
              </Reveal>
            </View>
            <View style={styles.sec}>
              <SectionHeader title={t("p.store.publishers")} />
              <FlatList
                horizontal
                data={[{ slug: undefined as string | undefined }, ...(sources.data?.categories ?? [])]}
                keyExtractor={(c) => c.slug ?? "all"}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chips}
                renderItem={({ item }) => (
                  <Chip
                    variant="filter"
                    label={item.slug ? categoryLabel(item.slug, t.locale) : t("p.store.all")}
                    selected={category === item.slug}
                    onPress={() => setCategory(item.slug)}
                  />
                )}
              />
              {sources.isLoading ? (
                <Skeleton height={220} />
              ) : sources.isError ? (
                <ErrorState
                  body={online ? t("p.store.loadFailed") : undefined}
                  onAction={() => void sources.refetch()}
                />
              ) : sources.data && sources.data.items.length > 0 ? (
                grid(sources.data.items)
              ) : (
                <EmptyState body={t("p.store.noResults")} />
              )}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

function PackageRail({ items, openPackage }: { items: CatalogPackage[]; openPackage: (id: string) => void }) {
  const { width } = useWindowDimensions();
  return (
    <FlatList
      horizontal
      data={items}
      keyExtractor={(p) => p.id}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.rail}
      renderItem={({ item, index }) => (
        <PackageRailItem
          pkg={item}
          index={index}
          width={Math.min(300, width * 0.78)}
          openPackage={openPackage}
        />
      )}
    />
  );
}

function PackageRailItem({
  pkg,
  index,
  width,
  openPackage,
}: {
  pkg: CatalogPackage;
  index: number;
  width: number;
  openPackage: (id: string) => void;
}) {
  const t = usePT();
  const toast = useToast();
  const following = usePackageFollowing(pkg);
  const m = useFollowPackage();
  return (
    <PackageCard
      pkg={pkg}
      enter={{ scope: "store-packages", index }}
      width={width}
      following={following}
      busy={m.isPending}
      onOpen={() => openPackage(pkg.id)}
      onToggle={() =>
        m.mutate(
          { id: pkg.id, follow: !following },
          {
            onSuccess: (r) => {
              if (r.added && r.added.length > 0)
                toast.show({ message: t("p.store.pkgAdded", { count: r.added.length }) });
            },
          },
        )
      }
    />
  );
}

function SearchResults({
  loading,
  error,
  data,
  onRetry,
  openPackage,
  openTopic,
  grid,
}: {
  loading: boolean;
  error: boolean;
  data: ReturnType<typeof useCatalogSearch>["data"];
  onRetry: () => void;
  openPackage: (id: string) => void;
  openTopic: (slug: string) => void;
  grid: (items: NonNullable<ReturnType<typeof useCatalogSources>["data"]>["items"]) => React.ReactNode;
}) {
  const t = usePT();
  const { colors } = useTheme();
  if (loading) return <Skeleton height={200} />;
  if (error) return <ErrorState onAction={onRetry} />;
  if (!data || (data.sources.length === 0 && data.topics.length === 0 && data.packages.length === 0))
    return <EmptyState body={t("p.store.noResults")} />;
  return (
    <View style={styles.sec}>
      {data.packages.length > 0 ? (
        <>
          <SectionHeader title={t("p.store.packages")} />
          <PackageRail items={data.packages} openPackage={openPackage} />
        </>
      ) : null}
      {data.sources.length > 0 ? (
        <>
          <SectionHeader title={t("p.store.publishers")} />
          {grid(data.sources)}
        </>
      ) : null}
      {data.topics.length > 0 ? (
        <>
          <SectionHeader title={t("p.myada.topics")} />
          <View style={styles.chips}>
            {data.topics.map((tp) => (
              <PressableScale
                key={tp.slug}
                accessibilityRole="link"
                accessibilityLabel={tp.name}
                haptic="tap"
                onPress={() => openTopic(tp.slug)}
                style={[styles.topic, { borderColor: colors.borderStrong }]}
              >
                <AppText variant="label">{tp.name}</AppText>
              </PressableScale>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { gap: 6 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, minHeight: 48 },
  input: { flex: 1, paddingVertical: 10 },
  sec: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  rail: { gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  topic: { borderWidth: 1, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, minHeight: 36 },
});
