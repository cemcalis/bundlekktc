import { StyleSheet, View } from "react-native";
import { AppText, DeltaChip, Icon } from "@/components";
import { usePrefs, useService } from "@/data";
import { useT } from "@/features/strings";
import { formatMoney } from "@/lib/format";
import { useTheme } from "@/theme";
import { useRH } from "./strings";

/** Currencies the drawer shows against the lira (the three people ask about) plus gram gold. */
const CODES = ["USD", "EUR", "GBP"] as const;

/**
 * Drawer card: weather of the chosen district and USD / EUR / GBP / gram gold in TRY. Values come from the
 * cached services module; when a source is down the card says so calmly ("Piyasa verisi şu an yok") and last
 * known values stay visible but dimmed. It never blocks the drawer.
 */
export function MarketsPanel() {
  const t = useT();
  const rh = useRH();
  const { colors, radii } = useTheme();
  const { prefs } = usePrefs();
  const fx = useService("fx");
  const gold = useService("gold");
  const weather = useService("weather", { district: prefs.district ?? "lefkosa" });

  const rates = CODES.map((c) => fx.data?.rates.find((r) => r.code === c)).filter((r) => r !== undefined);
  const gram = gold.data?.items.find((i) => i.kind === "gram");
  const gramValue = gram?.sell ?? gram?.buy ?? null;
  const loading = fx.isLoading || gold.isLoading || weather.isLoading;
  const marketsDown = rates.length === 0 && gramValue === null;
  const stale = fx.isStale || gold.isStale;
  if (loading && marketsDown && !weather.data) return null;

  return (
    <View
      accessibilityLabel={rh("rh.markets.title")}
      style={[
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
      ]}
    >
      <View style={styles.titleRow}>
        <AppText variant="overline" color="text2" accessibilityRole="header" style={styles.flex}>
          {rh("rh.markets.title")}
        </AppText>
        {stale && !marketsDown ? (
          <AppText variant="caption" color="text3">
            {rh("rh.markets.stale")}
          </AppText>
        ) : null}
      </View>
      <View style={styles.row}>
        <Icon name="CloudSun" size={18} color="brand" />
        {weather.data ? (
          <AppText variant="number" color="text1">
            {`${Math.round(weather.data.current.tempC)}° `}
            <AppText variant="bodySm" color="text2">
              {weather.data.current.conditionLabel}
            </AppText>
          </AppText>
        ) : (
          <AppText variant="bodySm" color="text3">
            {rh("rh.markets.noWeather")}
          </AppText>
        )}
      </View>
      {marketsDown ? (
        <AppText variant="bodySm" color="text3">
          {rh("rh.markets.none")}
        </AppText>
      ) : (
        <View style={[styles.grid, { opacity: stale ? 0.7 : 1 }]}>
          {rates.map((r) => (
            <MarketCell
              key={r.code}
              label={r.code}
              value={formatMoney(r.mid ?? r.sell ?? r.buy ?? 0, "TRY", t.intl, 2)}
              delta={r.changePct}
            />
          ))}
          {gramValue !== null ? (
            <MarketCell
              label={rh("rh.markets.gram")}
              value={formatMoney(gramValue, "TRY", t.intl, 0)}
              delta={gram?.changePct ?? null}
            />
          ) : null}
        </View>
      )}
    </View>
  );
}

function MarketCell({ label, value, delta }: { label: string; value: string; delta: number | null }) {
  const t = useT();
  return (
    <View style={styles.cell} accessible accessibilityLabel={`${label} ${value}`}>
      <AppText variant="labelSm" color="text2">
        {label}
      </AppText>
      <View style={styles.valueRow}>
        <AppText variant="number" color="text1">
          {value}
        </AppText>
        {delta !== null ? (
          <DeltaChip
            value={delta}
            label={`${delta >= 0 ? "+" : ""}${t.number(delta, { maximumFractionDigits: 1 })}%`}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", rowGap: 10 },
  cell: { width: "50%", gap: 2, paddingEnd: 8 },
  valueRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: 6, rowGap: 2 },
});
