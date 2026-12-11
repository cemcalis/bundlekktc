import { pickName } from "@ada/shared";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, DeltaChip, Figure, Icon, ShimmerProvider, Skeleton, WidgetShell } from "@/components";
import { useService } from "@/data";
import { type FKey, useT } from "@/features/strings";
import { formatMoney } from "@/lib/format";
import { useTheme, withAlpha } from "@/theme";
import { countdownParts, daysUntil, weatherIcon } from "./helpers";

const WaitBox = ({ w = 140 }: { w?: number | `${number}%` }) => (
  <ShimmerProvider>
    <Skeleton width={w} height={32} />
  </ShimmerProvider>
);

interface Meta {
  data?: { source: string; fetchedAt: string; stale: boolean } | undefined;
  fetchedAt: string | null;
  isStale: boolean;
}
const meta = (s: Meta) => ({
  source: s.data?.source,
  checkedAt: s.data?.fetchedAt ?? s.fetchedAt,
  stale: s.isStale || !!s.data?.stale,
});

export function WeatherWidget({
  district,
  onPress,
  trailing,
}: {
  district: string;
  onPress?: () => void;
  trailing?: React.ReactNode;
}) {
  const t = useT();
  const { colors } = useTheme();
  const w = useService("weather", { district });
  const d = w.data;
  return (
    <WidgetShell
      title={t("rehber.weather")}
      icon="CloudSun"
      {...meta(w)}
      ttlMs={30 * 60_000}
      onPress={onPress}
      trailing={trailing}
    >
      {d ? (
        <View style={styles.gap}>
          <View style={styles.row}>
            <Icon name={weatherIcon(d.current.condition)} size={44} color="brand" strokeWidth={1.6} />
            <Figure large>{`${t.number(Math.round(d.current.tempC))}°`}</Figure>
            <View style={styles.flex}>
              <AppText variant="body">{d.current.conditionLabel}</AppText>
              <AppText variant="caption" color="text3">
                {[
                  d.current.feelsLikeC !== null
                    ? t("rehber.feelsLike", { temp: t.number(Math.round(d.current.feelsLikeC)) })
                    : null,
                  d.current.windKph !== null
                    ? t("rehber.wind", { speed: t.number(Math.round(d.current.windKph)) })
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </AppText>
            </View>
          </View>
          <View style={styles.strip}>
            {d.daily.slice(0, 4).map((x) => (
              <View
                key={x.date}
                style={styles.day}
                accessible
                accessibilityLabel={`${new Date(x.date).toLocaleDateString(t.intl, { weekday: "long" })}, ${Math.round(x.maxC)}° / ${Math.round(x.minC)}°`}
              >
                <AppText variant="labelSm" color="text3">
                  {new Date(`${x.date}T12:00:00`).toLocaleDateString(t.intl, { weekday: "short" })}
                </AppText>
                <Icon name={weatherIcon(x.condition)} size={20} color={colors.text2} />
                <AppText variant="labelSm">{`${t.number(Math.round(x.maxC))}°`}</AppText>
                <AppText variant="caption" color="text3">{`${t.number(Math.round(x.minC))}°`}</AppText>
              </View>
            ))}
          </View>
        </View>
      ) : (
        <WaitBox />
      )}
    </WidgetShell>
  );
}

export function FxWidget({
  onPress,
  rows = 3,
  showGold = true,
}: {
  onPress?: () => void;
  rows?: number;
  showGold?: boolean;
}) {
  const t = useT();
  const fx = useService("fx");
  const gold = useService("gold");
  const gram = gold.data?.items.find((i) => i.kind === "gram");
  const rates = (fx.data?.rates ?? []).filter((r) => ["USD", "EUR", "GBP"].includes(r.code)).slice(0, rows);
  const line = (key: string, label: string, value: number | null, delta: number | null, digits = 2) => (
    <View key={key} style={styles.fxRow}>
      <AppText variant="label" color="text2" style={styles.code}>
        {label}
      </AppText>
      <View style={styles.flex}>
        <Figure>{value !== null ? formatMoney(value, "TRY", t.intl, digits) : "–"}</Figure>
      </View>
      {delta !== null ? (
        <DeltaChip
          value={delta}
          label={`${delta >= 0 ? "+" : ""}${t.number(delta, { maximumFractionDigits: 2 })}%`}
        />
      ) : null}
    </View>
  );
  return (
    <WidgetShell
      title={t("rehber.fx")}
      icon="BadgeTurkishLira"
      {...meta(fx)}
      ttlMs={15 * 60_000}
      onPress={onPress}
    >
      <View style={styles.gap}>
        {rates.map((r) => line(r.code, r.code, r.mid, r.changePct))}
        {showGold && gram?.sell ? line("gram", t("rehber.goldGram"), gram.sell, gram.changePct, 0) : null}
        {!fx.data ? <WaitBox w="80%" /> : null}
      </View>
    </WidgetShell>
  );
}

const PRAYERS = ["imsak", "gunes", "ogle", "ikindi", "aksam", "yatsi"] as const;

export function PrayerWidget({ district, onPress }: { district: string; onPress?: () => void }) {
  const t = useT();
  const { colors, radii } = useTheme();
  const p = useService("prayer", { district });
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const d = p.data;
  const next = d?.next?.name;
  const left = d?.next ? countdownParts(d.next.at, now) : null;
  return (
    <WidgetShell title={t("rehber.prayer")} icon="Moon" {...meta(p)} ttlMs={24 * 3_600_000} onPress={onPress}>
      {d ? (
        <View style={styles.gap}>
          {next && left ? (
            <AppText variant="label" color="brand" accessibilityLiveRegion="polite">
              {t("rehber.prayerNext", {
                name: t(`rehber.prayer.${next}` as FKey),
                left: `${left.h} ${t.locale === "tr" ? "sa" : "h"} ${left.m} ${t.locale === "tr" ? "dk" : "min"}`, // ada-allow-physical
              })}
            </AppText>
          ) : null}
          <View style={styles.cells}>
            {PRAYERS.map((k) => {
              const active = k === next;
              return (
                <View
                  key={k}
                  style={[
                    styles.cell,
                    {
                      backgroundColor: active ? colors.brand : withAlpha(colors.text1, 0.07),
                      borderRadius: radii.md,
                    },
                  ]}
                  accessible
                  accessibilityLabel={`${t(`rehber.prayer.${k}` as FKey)} ${d.times[k]}`}
                >
                  <AppText variant="caption" color={active ? "brandContrast" : "text3"}>
                    {t(`rehber.prayer.${k}` as FKey)}
                  </AppText>
                  <AppText variant="number" color={active ? "brandContrast" : "text1"}>
                    {d.times[k]}
                  </AppText>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <WaitBox />
      )}
    </WidgetShell>
  );
}

export function HolidayWidget({ onPress }: { onPress?: () => void }) {
  const t = useT();
  const { colors, radii } = useTheme();
  const h = useService("holidays");
  const upcoming = (h.data?.items ?? []).filter((x) => daysUntil(x.endDate ?? x.date) >= 0).slice(0, 2);
  return (
    <WidgetShell
      title={t("rehber.holidays")}
      icon="CalendarDays"
      {...meta(h)}
      ttlMs={24 * 3_600_000}
      onPress={onPress}
    >
      {h.data ? (
        <View style={styles.gap}>
          {upcoming.map((x) => {
            const days = daysUntil(x.date);
            const dt = new Date(`${x.date}T12:00:00`);
            return (
              <View key={x.date + x.nameTr} style={styles.holiday}>
                <View
                  style={[styles.dateBox, { backgroundColor: colors.accentSoft, borderRadius: radii.md }]}
                >
                  <AppText variant="overline" color="accentText">
                    {dt.toLocaleDateString(t.intl, { month: "short" })}
                  </AppText>
                  <AppText variant="h3" color="accentText">
                    {dt.getDate()}
                  </AppText>
                </View>
                <View style={styles.flex}>
                  <AppText variant="label">{pickName(t.locale, { tr: x.nameTr, en: x.nameEn })}</AppText>
                  <AppText variant="caption" color="text3">
                    {days <= 0 ? t("rehber.holidayToday") : t("rehber.holidayIn", { count: days })}
                  </AppText>
                </View>
              </View>
            );
          })}
        </View>
      ) : (
        <WaitBox />
      )}
    </WidgetShell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  strip: { flexDirection: "row", justifyContent: "space-between" },
  day: { alignItems: "center", gap: 4, flex: 1 },
  fxRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  code: { width: 84 },
  cells: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: { flexGrow: 1, flexBasis: "30%", alignItems: "center", paddingVertical: 8, gap: 2 },
  holiday: { flexDirection: "row", alignItems: "center", gap: 12 },
  dateBox: { width: 52, height: 56, alignItems: "center", justifyContent: "center" },
});
