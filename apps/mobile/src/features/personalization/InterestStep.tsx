import { CATEGORIES, pickName } from "@ada/shared";
import { StyleSheet, View } from "react-native";
import { AppText, Chip, Icon, PressableScale, Skeleton } from "@/components";
import { usePrefs } from "@/data";
import { useCatalogSuggestions } from "@/features/catalog/hooks";
import { usePT } from "@/features/catalog/strings";
import { packageIcon } from "@/features/catalog/ui";
import { useTheme } from "@/theme";

export interface InterestPick {
  interests: string[];
  packageIds: string[];
}

/**
 * Onboarding interests: server-curated interest chips (with icons) plus a few ready-made packages.
 * Falls back to the plain category list when the catalog is unreachable (first run offline).
 */
export function InterestStep({
  value,
  onChange,
}: {
  value: InterestPick;
  onChange: (v: InterestPick) => void;
}) {
  const t = usePT();
  const { prefs } = usePrefs();
  const { colors, radii } = useTheme();
  const q = useCatalogSuggestions({
    region: prefs.region,
    district: prefs.district ?? undefined,
    interests: value.interests,
  });
  const toggle = (k: "interests" | "packageIds", id: string) =>
    onChange({ ...value, [k]: value[k].includes(id) ? value[k].filter((x) => x !== id) : [...value[k], id] });

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {q.data
          ? q.data.interests.map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                icon={packageIcon(c.icon)}
                selected={value.interests.includes(c.id)}
                onPress={() => toggle("interests", c.id)}
              />
            ))
          : q.isLoading
            ? [0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} width={96} height={36} radius={18} />)
            : CATEGORIES.map((c) => (
                <Chip
                  key={c.slug}
                  label={pickName(t.locale, c)}
                  selected={value.interests.includes(`cat:${c.slug}`)}
                  onPress={() => toggle("interests", `cat:${c.slug}`)}
                />
              ))}
      </View>
      {q.data && q.data.packages.length > 0 ? (
        <View style={styles.wrap}>
          <AppText variant="h2" accessibilityRole="header">
            {t("p.onb.packages.title")}
          </AppText>
          <AppText variant="bodySm" color="text2">
            {t("p.onb.packages.body")}
          </AppText>
          {q.data.packages.slice(0, 4).map((p) => {
            const on = value.packageIds.includes(p.id);
            return (
              <PressableScale
                key={p.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={p.name}
                haptic="tap"
                onPress={() => toggle("packageIds", p.id)}
                style={[
                  styles.pkg,
                  {
                    borderRadius: radii.lg,
                    borderColor: on ? colors.brand : colors.border,
                    backgroundColor: on ? colors.brandSoft : colors.surface,
                  },
                ]}
              >
                <Icon
                  name={on ? "Check" : packageIcon(p.icon)}
                  size={20}
                  color={on ? "brandSoftText" : "text2"}
                />
                <View style={styles.flex}>
                  <AppText variant="label">{p.name}</AppText>
                  <AppText variant="caption" color="text3" numberOfLines={1}>
                    {p.description}
                  </AppText>
                </View>
              </PressableScale>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  pkg: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderWidth: 1, minHeight: 56 },
});
