import { CATEGORIES, pickName } from "@ada/shared";
import { StyleSheet, View } from "react-native";
import { Chip, Skeleton } from "@/components";
import { usePrefs } from "@/data";
import { useCatalogSuggestions } from "@/features/catalog/hooks";
import { packageIcon } from "@/features/catalog/ui";
import { useST } from "@/features/settings/senior-strings";

import { MAX_INTERESTS, togglePick } from "./picks";

export { MAX_INTERESTS, togglePick };

/**
 * First-run interests: only chips (3 to 5), no packages and no extra choices. Server-curated chips when
 * the catalog answers, the plain category list when we are offline on first launch.
 */
export function InterestChips({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const st = useST();
  const { prefs } = usePrefs();
  const q = useCatalogSuggestions({
    region: prefs.region,
    district: prefs.district ?? undefined,
    interests: value,
  });
  return (
    <View style={styles.chips}>
      {q.data
        ? q.data.interests
            .slice(0, 12)
            .map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                icon={packageIcon(c.icon)}
                selected={value.includes(c.id)}
                onPress={() => onChange(togglePick(value, c.id))}
              />
            ))
        : q.isLoading
          ? [0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} width={104} height={44} radius={22} />)
          : CATEGORIES.map((c) => (
              <Chip
                key={c.slug}
                label={pickName(st.locale, c)}
                selected={value.includes(`cat:${c.slug}`)}
                onPress={() => onChange(togglePick(value, `cat:${c.slug}`))}
              />
            ))}
    </View>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: "row", flexWrap: "wrap", gap: 10 } });
