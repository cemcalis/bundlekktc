import type { CatalogPackage, CatalogSource } from "@ada/shared";
import { StyleSheet, View } from "react-native";
import { AppText, Chip, GlassPanel, Icon, type IconName, PressableScale, SourceBadge } from "@/components";
import { useFollows, useToggleFollow } from "@/data";
import { useTheme } from "@/theme";
import { usePT } from "./strings";

const ICONS: Record<CatalogPackage["icon"], IconName> = {
  newspaper: "Newspaper",
  "trending-up": "TrendingUp",
  trophy: "Trophy",
  cpu: "Cpu",
  "heart-pulse": "HeartPulse",
  "graduation-cap": "GraduationCap",
  "palm-tree": "TreePalm",
  sparkles: "Sparkles",
  globe: "Globe",
  vote: "Vote",
  landmark: "Landmark",
  "map-pin": "MapPin",
  languages: "Languages",
  building: "Building2",
};
export const packageIcon = (i: CatalogPackage["icon"]): IconName => ICONS[i] ?? "Newspaper";

/** +/✓ pill for one publisher (kind "source"). Optimistic through useToggleFollow. */
export function SourceFollowChip({ source }: { source: Pick<CatalogSource, "id" | "name"> }) {
  const t = usePT();
  const follows = useFollows().data;
  const toggle = useToggleFollow();
  const on = !!follows?.some((f) => f.kind === "source" && f.ref === source.id);
  return (
    <Chip
      variant="follow"
      selected={on}
      label={on ? t("p.store.followed") : t("p.store.follow")}
      accessibilityLabel={t(on ? "p.store.unfollowA11y" : "p.store.followA11y", { name: source.name })}
      onPress={() => toggle.mutate({ kind: "source", ref: source.id, follow: !on })}
    />
  );
}

/** Publisher tile: logo, name, followers, follow pill. Tap opens the source hub. */
export function PublisherTile({
  source,
  onOpen,
  enter,
}: {
  source: CatalogSource;
  onOpen: () => void;
  enter?: { scope: string; index: number };
}) {
  const t = usePT();
  const { radii } = useTheme();
  return (
    <GlassPanel radius={radii.lg} padding={14} enter={enter} style={styles.tile}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={source.name}
        haptic="tap"
        onPress={onOpen}
        style={styles.tileTop}
      >
        <SourceBadge source={source} size={32} showName={false} />
        <AppText variant="label" numberOfLines={2} accessibilityRole="header">
          {source.name}
        </AppText>
        <AppText variant="caption" color="text3" numberOfLines={1}>
          {source.linkOnly
            ? t("p.store.linkOnly")
            : source.followerCount > 0
              ? t("p.store.followers", { count: source.followerCount })
              : t("p.store.newSource")}
        </AppText>
      </PressableScale>
      <SourceFollowChip source={source} />
    </GlassPanel>
  );
}

/** Package card for the horizontal rail. */
export function PackageCard({
  pkg,
  width,
  onOpen,
  following,
  onToggle,
  busy,
  enter,
}: {
  enter?: { scope: string; index: number };
  pkg: CatalogPackage;
  width: number;
  onOpen: () => void;
  following: boolean;
  onToggle: () => void;
  busy?: boolean;
}) {
  const t = usePT();
  const { colors, radii } = useTheme();
  return (
    <GlassPanel
      radius={radii.xl}
      padding={16}
      tint={colors.brand}
      enter={enter}
      style={{ width, ...styles.pkg }}
    >
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={pkg.name}
        haptic="tap"
        onPress={onOpen}
        style={styles.pkgTop}
      >
        <View style={[styles.pkgIcon, { backgroundColor: colors.brandSoft, borderRadius: radii.lg }]}>
          <Icon name={packageIcon(pkg.icon)} size={24} color="brandSoftText" />
        </View>
        <AppText variant="h2" numberOfLines={2} accessibilityRole="header">
          {pkg.name}
        </AppText>
        <AppText variant="bodySm" color="text2" numberOfLines={3}>
          {pkg.description}
        </AppText>
        <AppText variant="caption" color="text3">
          {t("p.store.sourcesCount", { count: pkg.counts.sources })}
          {pkg.counts.topics > 0 ? ` · ${t("p.store.topicsCount", { count: pkg.counts.topics })}` : ""}
        </AppText>
      </PressableScale>
      <Chip
        variant="follow"
        selected={following}
        disabled={busy}
        label={following ? t("p.store.followed") : t("p.store.follow")}
        accessibilityLabel={`${following ? t("p.store.followedAll") : t("p.store.followAll")}: ${pkg.name}`}
        onPress={onToggle}
      />
    </GlassPanel>
  );
}

/** A package counts as followed when every follow it contains is in the device's follows. */
export function usePackageFollowing(pkg: Pick<CatalogPackage, "follows"> | undefined): boolean {
  const follows = useFollows().data;
  if (!pkg || pkg.follows.length === 0 || !follows) return false;
  return pkg.follows.every((p) => follows.some((f) => f.kind === p.kind && f.ref === p.ref));
}

const styles = StyleSheet.create({
  tile: { gap: 12, alignItems: "flex-start" },
  tileTop: { gap: 8, alignSelf: "stretch", alignItems: "flex-start" },
  pkg: { gap: 12, alignItems: "flex-start" },
  pkgTop: { gap: 8, alignSelf: "stretch", alignItems: "flex-start" },
  pkgIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center" },
});
