import { useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  ScreenTopBar,
  SectionHeader,
  Skeleton,
  SourceBadge,
  useGutter,
  useToast,
} from "@/components";
import { useIsOnline } from "@/data";
import { downloadGroup, storiesForPackage, useDownloadJob } from "@/features/offline/downloader";
import { useDownloadGroups, useRefreshOffline } from "@/features/offline/hooks";
import { downloadsHref } from "@/features/reader/href";
import { categoryLabel } from "@/lib/categories";
import { useTheme } from "@/theme";
import { useCatalogPackage, useFollowPackage } from "./hooks";
import { usePT } from "./strings";
import { packageIcon, SourceFollowChip, usePackageFollowing } from "./ui";

/** Package detail: what is inside, follow the whole package, download it for offline reading. */
export default function PackageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pid = String(id ?? "");
  const t = usePT();
  const router = useRouter();
  const gutter = useGutter();
  const toast = useToast();
  const online = useIsOnline();
  const { colors, radii } = useTheme();
  const pkg = useCatalogPackage(pid);
  const d = pkg.data;
  const following = usePackageFollowing(d);
  const follow = useFollowPackage();
  const job = useDownloadJob();
  const groups = useDownloadGroups().data;
  const refresh = useRefreshOffline();
  const gid = `package:${pid}`;
  const downloaded = !!groups?.some((g) => g.id === gid && g.count > 0);
  const busy = job.groupId === gid && !job.error;

  const download = async () => {
    if (!d) return;
    const stories = await storiesForPackage(d);
    const r = await downloadGroup(
      { id: gid, kind: "package", title: d.name },
      stories.map((s) => s.shortId),
    );
    void refresh();
    if (r.error === "network") toast.show({ message: t("p.off.needNetwork") });
    else if (r.error === "wifi") toast.show({ message: t("p.off.wifiBlocked") });
    else if (r.error) toast.show({ message: t("p.off.failed") });
    else toast.show({ message: t("p.off.done", { count: r.stored }) });
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <ScreenTopBar
        title={d ? undefined : t("p.store.packages")}
        onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      />
      {pkg.isLoading ? (
        <View style={{ padding: gutter, gap: 12 }}>
          <Skeleton height={64} />
          <Skeleton height={120} />
        </View>
      ) : pkg.isError || !d ? (
        pkg.error && (pkg.error as { status?: number }).status === 404 ? (
          <EmptyState body={t("p.store.noResults")} />
        ) : (
          <ErrorState onAction={() => void pkg.refetch()} />
        )
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 48, gap: 20 }}>
          <View style={styles.head}>
            <View style={[styles.icon, { backgroundColor: colors.brandSoft, borderRadius: radii.xl }]}>
              <Icon name={packageIcon(d.icon)} size={32} color="brandSoftText" />
            </View>
            <AppText variant="display" accessibilityRole="header">
              {d.name}
            </AppText>
            <AppText variant="body" color="text2">
              {d.description}
            </AppText>
            <AppText variant="caption" color="text3">
              {d.followerCount > 0 ? `${t("p.store.followers", { count: d.followerCount })} · ` : ""}
              {t("p.store.sourcesCount", { count: d.counts.sources })}
            </AppText>
          </View>
          <View style={styles.actions}>
            <Button
              block
              icon={following ? "Check" : "Plus"}
              variant={following ? "secondary" : "primary"}
              loading={follow.isPending}
              label={following ? t("p.store.followedAll") : t("p.store.followAll")}
              onPress={() =>
                follow.mutate(
                  { id: d.id, follow: !following },
                  {
                    onSuccess: (r) => {
                      if (r.added && r.added.length > 0)
                        toast.show({ message: t("p.store.pkgAdded", { count: r.added.length }) });
                      if (r.skipped && r.skipped.length > 0)
                        toast.show({ message: t("p.store.pkgSkipped", { count: r.skipped.length }) });
                    },
                  },
                )
              }
            />
            <Button
              block
              variant="secondary"
              icon={downloaded ? "Check" : "Download"}
              loading={busy}
              disabled={!online && !downloaded}
              label={
                busy
                  ? t("p.off.downloading", { done: job.done, total: job.total })
                  : downloaded
                    ? t("p.store.pkgDownloaded")
                    : t("p.store.pkgDownload")
              }
              onPress={downloaded ? () => router.push(downloadsHref()) : () => void download()}
            />
          </View>

          <SectionHeader title={t("p.store.pkgContains")} />
          <View style={styles.list}>
            {d.sources.map((s) => (
              <View key={s.id} style={[styles.row, { borderBottomColor: colors.border }]}>
                <View style={styles.flex}>
                  <SourceBadge source={s} size={32} />
                </View>
                <SourceFollowChip source={s} />
              </View>
            ))}
          </View>
          {d.topics.length > 0 ? (
            <View style={styles.block}>
              <AppText variant="labelSm" color="text2">
                {t("p.store.pkgTopics")}
              </AppText>
              <View style={styles.chips}>
                {d.topics.map((tp) => (
                  <Chip
                    key={tp.slug}
                    label={tp.name}
                    onPress={() => router.push({ pathname: "/topic/[slug]", params: { slug: tp.slug } })}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {d.districts.length > 0 ? (
            <View style={styles.block}>
              <AppText variant="labelSm" color="text2">
                {t("p.store.pkgDistricts")}
              </AppText>
              <View style={styles.chips}>
                {d.districts.map((x) => (
                  <Chip
                    key={x.id}
                    label={x.name}
                    onPress={() => router.push({ pathname: "/district/[id]", params: { id: x.id } })}
                  />
                ))}
              </View>
            </View>
          ) : null}
          {d.categories.length > 0 ? (
            <View style={styles.chips}>
              {d.categories.map((c) => (
                <Chip key={c.slug} label={categoryLabel(c.slug, t.locale)} selected />
              ))}
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { gap: 10, alignItems: "flex-start", paddingTop: 8 },
  icon: { width: 64, height: 64, alignItems: "center", justifyContent: "center" },
  actions: { gap: 10 },
  list: { gap: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  block: { gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
