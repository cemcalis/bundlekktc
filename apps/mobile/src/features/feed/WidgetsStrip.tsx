import { ScrollView, StyleSheet, View } from "react-native";
import { AppText, DeltaChip, Icon, PressableScale, useGutter } from "@/components";
import { usePrefs, useService } from "@/data";
import { useT } from "@/features/strings";
import { formatMoney } from "@/lib/format";
import { useTheme } from "@/theme";
import { useRH } from "./strings";

/** Slim finance + weather strip under the tabs; stale values dim instead of disappearing. */
export function WidgetsStrip({ onPress }: { onPress: () => void }) {
  const t = useT();
  const rh = useRH();
  const { colors, radii } = useTheme();
  const gutter = useGutter();
  const { prefs } = usePrefs();
  const fx = useService("fx");
  const gold = useService("gold");
  const weather = useService("weather", { district: prefs.district ?? "lefkosa" });
  const cells: { key: string; label: string; value: string; delta: number | null }[] = [];
  for (const r of fx.data?.rates ?? []) {
    if (r.code === "CHF") continue;
    cells.push({
      key: r.code,
      label: r.code,
      value: formatMoney(r.mid, "TRY", t.intl, 2),
      delta: r.changePct,
    });
  }
  const gram = gold.data?.items.find((i) => i.kind === "gram");
  if (gram?.sell) {
    cells.push({
      key: "gram",
      label: t("feed.gram"),
      value: formatMoney(gram.sell, "TRY", t.intl, 0),
      delta: gram.changePct,
    });
  }
  if (cells.length === 0 && !weather.data) {
    // Upstream down and nothing cached: one quiet line instead of an empty strip (still loading: nothing).
    if (!(fx.isError && gold.isError)) return null;
    return (
      <AppText variant="caption" color="text3" accessibilityRole="text">
        {rh("rh.markets.none")}
      </AppText>
    );
  }
  const dim = fx.isStale ? 0.62 : 1;
  return (
    <View style={{ marginHorizontal: -gutter }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[styles.row, { paddingHorizontal: gutter }]}
        accessibilityLabel={t("feed.widgets.fx")}
      >
        {weather.data ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`${t("feed.widgets.weather")}: ${Math.round(weather.data.current.tempC)}°, ${weather.data.current.conditionLabel}`}
            onPress={onPress}
            style={[
              styles.cell,
              { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.pill },
            ]}
          >
            <Icon name="CloudSun" size={16} color="brand" />
            <AppText variant="number" color="text1">{`${Math.round(weather.data.current.tempC)}°`}</AppText>
          </PressableScale>
        ) : null}
        {cells.map((c) => (
          <PressableScale
            key={c.key}
            accessibilityRole="button"
            accessibilityLabel={`${c.label} ${c.value}`}
            onPress={onPress}
            style={[
              styles.cell,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radii.pill,
                opacity: dim,
              },
            ]}
          >
            <AppText variant="labelSm" color="text2">
              {c.label}
            </AppText>
            <AppText variant="number" color="text1">
              {c.value}
            </AppText>
            {c.delta !== null ? (
              <DeltaChip
                value={c.delta}
                label={`${c.delta >= 0 ? "+" : ""}${t.number(c.delta, { maximumFractionDigits: 1 })}%`}
              />
            ) : null}
          </PressableScale>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: 8, paddingVertical: 2, alignItems: "center" },
  cell: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    minHeight: 36,
  },
});
