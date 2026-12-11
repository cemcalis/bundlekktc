import type { CatalogPackage } from "@ada/shared";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  PressableScale,
  SectionHeader,
  Skeleton,
  SourceBadge,
  useGutter,
} from "@/components";
import { useIsOnline, useToggleFollow, useToggleMute } from "@/data";
import { useMyAda } from "@/features/catalog/hooks";
import { usePT } from "@/features/catalog/strings";
import { packageIcon, SourceFollowChip } from "@/features/catalog/ui";
import { packageHref, storeHref } from "@/features/reader/href";
import { categoryLabel } from "@/lib/categories";
import { useTheme } from "@/theme";

/** Benim Ada'm: everything this device follows, grouped, each with a one-tap way to change it. */
export function MyAdaPanel() {
  const t = usePT();
  const router = useRouter();
  const gutter = useGutter();
  const online = useIsOnline();
  const { colors, radii } = useTheme();
  const me = useMyAda();
  const follow = useToggleFollow();
  const mute = useToggleMute();
  const d = me.data;

  if (me.isLoading)
    return (
      <View style={{ padding: gutter, gap: 12 }}>
        <Skeleton height={80} />
        <Skeleton height={120} />
      </View>
    );
  if (me.isError) return <ErrorState onAction={() => void me.refetch()} />;
  if (!d || d.followCount === 0)
    return (
      <EmptyState
        body={online ? t("p.myada.empty") : t("p.off.bannerTitle")}
        actionLabel={t("p.foryou.cta")}
        onAction={() => router.push(storeHref())}
      />
    );

  return (
    <View style={[styles.wrap, { paddingHorizontal: gutter }]}>
      <Button
        block
        variant="secondary"
        icon="Store"
        label={t("p.myada.manage")}
        onPress={() => router.push(storeHref())}
      />
      {d.packages.length > 0 ? (
        <View style={styles.sec}>
          <SectionHeader title={t("p.myada.packages")} />
          {d.packages.map(({ package: p, followed, total, complete }) => (
            <PackageRow
              key={p.id}
              pkg={p}
              followed={followed}
              total={total}
              complete={complete}
              onOpen={() => router.push(packageHref(p.id))}
            />
          ))}
        </View>
      ) : null}
      {d.sources.length > 0 ? (
        <View style={styles.sec}>
          <SectionHeader title={t("p.myada.publishers")} />
          {d.sources.map((s) => (
            <View key={s.id} style={[styles.row, { borderBottomColor: colors.border }]}>
              <PressableScale
                accessibilityRole="link"
                accessibilityLabel={s.name}
                haptic="tap"
                onPress={() => router.push({ pathname: "/source/[id]", params: { id: s.id } })}
                style={styles.flex}
              >
                <SourceBadge source={s} size={32} />
              </PressableScale>
              <SourceFollowChip source={s} />
            </View>
          ))}
        </View>
      ) : null}
      {d.topics.length > 0 ? (
        <ChipSection title={t("p.myada.topics")}>
          {d.topics.map((tp) => (
            <Chip
              key={tp.slug}
              variant="follow"
              selected
              label={tp.name}
              onPress={() => follow.mutate({ kind: "topic", ref: tp.slug, follow: false })}
            />
          ))}
        </ChipSection>
      ) : null}
      {d.districts.length > 0 ? (
        <ChipSection title={t("p.myada.districts")}>
          {d.districts.map((x) => (
            <Chip
              key={x.id}
              variant="follow"
              selected
              label={x.name}
              onPress={() => follow.mutate({ kind: "district", ref: x.id, follow: false })}
            />
          ))}
        </ChipSection>
      ) : null}
      {d.categories.length > 0 ? (
        <ChipSection title={t("p.myada.categories")}>
          {d.categories.map((c) => (
            <Chip
              key={c.slug}
              variant="follow"
              selected
              label={categoryLabel(c.slug, t.locale)}
              onPress={() => follow.mutate({ kind: "category", ref: c.slug, follow: false })}
            />
          ))}
        </ChipSection>
      ) : null}
      {d.mutes.length > 0 ? (
        <ChipSection title={t("p.myada.muted")}>
          {d.mutes.map((m) => (
            <Chip
              key={`${m.kind}:${m.ref}`}
              icon="BellOff"
              selected
              label={m.ref}
              onPress={() => mute.mutate({ kind: m.kind, ref: m.ref, mute: false })}
            />
          ))}
        </ChipSection>
      ) : null}
      <View style={{ height: radii.sm }} />
    </View>
  );
}

function ChipSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.sec}>
      <SectionHeader title={title} />
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

function PackageRow({
  pkg,
  followed,
  total,
  complete,
  onOpen,
}: {
  pkg: CatalogPackage;
  followed: number;
  total: number;
  complete: boolean;
  onOpen: () => void;
}) {
  const t = usePT();
  const { colors, radii } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${pkg.name} ${followed}/${total}`}
      haptic="tap"
      onPress={onOpen}
      style={[
        styles.pkg,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
      ]}
    >
      <View style={[styles.pkgIcon, { backgroundColor: colors.brandSoft, borderRadius: radii.md }]}>
        <Icon name={complete ? "Check" : packageIcon(pkg.icon)} size={20} color="brandSoftText" />
      </View>
      <View style={styles.flex}>
        <AppText variant="label">{pkg.name}</AppText>
        <AppText variant="caption" color="text3">
          {t("p.myada.progress", { followed, total })}
        </AppText>
      </View>
      <Icon name="ChevronRight" size={18} color="text3" directional />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { gap: 20, paddingBottom: 48 },
  sec: { gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pkg: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 64,
  },
  pkgIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
});
