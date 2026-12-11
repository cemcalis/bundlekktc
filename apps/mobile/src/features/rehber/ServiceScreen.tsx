import { pickName } from "@ada/shared";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  DeltaChip,
  EmptyState,
  ErrorState,
  Figure,
  GlassScene,
  Icon,
  PressableScale,
  ScreenTopBar,
  ShimmerProvider,
  Skeleton,
  useGutter,
  WidgetGlassProvider,
  WidgetShell,
} from "@/components";
import { usePrefs, useService } from "@/data";
import { DistrictSheet, districtLabel } from "@/features/common/DistrictSheet";
import { useNav } from "@/features/common/nav";
import { openExternal } from "@/features/share/share-actions";
import { type FKey, useT } from "@/features/strings";
import { formatMoney } from "@/lib/format";
import { useTheme } from "@/theme";
import { daysUntil, mapsUrl, telUrl, weatherIcon } from "./helpers";
import { FxWidget, PrayerWidget, WeatherWidget } from "./widgets";

const KINDS = ["weather", "fx", "gold", "prayer", "pharmacies", "holidays", "emergency", "outages"] as const;
type Kind = (typeof KINDS)[number];

/** Rehber detail screens: one component per service kind, all with source + last-check provenance. */
export default function ServiceScreen() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const t = useT();
  const gutter = useGutter();
  const nav = useNav();
  const { colors } = useTheme();
  const { prefs } = usePrefs();
  const [pick, setPick] = useState(false);
  const district = prefs.district ?? "lefkosa";
  const valid = (KINDS as readonly string[]).includes(kind ?? "");
  const k = kind as Kind;
  const titleKey = `rehber.${k}` as FKey;
  const needsDistrict = k === "weather" || k === "prayer" || k === "pharmacies";
  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <GlassScene>
        <WidgetGlassProvider>
          <ScreenTopBar
            title={valid ? t(titleKey) : t("f.notFoundTitle")}
            onBack={nav.back}
            trailing={
              needsDistrict ? (
                <Button
                  variant="ghost"
                  icon="MapPinned"
                  label={districtLabel(district, t.locale)}
                  onPress={() => setPick(true)}
                  accessibilityLabel={t("rehber.changeDistrict")}
                />
              ) : null
            }
          />
          <ScrollView contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 56, gap: 16 }}>
            {!valid ? (
              <EmptyState
                title={t("f.notFoundTitle")}
                body={t("f.notFoundBody")}
                actionLabel={t("f.goHome")}
                onAction={() => nav.router.replace("/")}
              />
            ) : null}
            {k === "weather" ? <WeatherDetail district={district} /> : null}
            {k === "fx" ? <FxDetail /> : null}
            {k === "gold" ? <GoldDetail /> : null}
            {k === "prayer" ? <PrayerWidget district={district} /> : null}
            {k === "pharmacies" ? <Pharmacies district={district} /> : null}
            {k === "holidays" ? <Holidays /> : null}
            {k === "emergency" ? <Emergency /> : null}
            {k === "outages" ? <Outages /> : null}
          </ScrollView>
        </WidgetGlassProvider>
      </GlassScene>
      <DistrictSheet visible={pick} onClose={() => setPick(false)} />
    </View>
  );
}

const Wait = () => (
  <ShimmerProvider>
    <View style={{ gap: 10 }}>
      <Skeleton width="100%" height={72} />
      <Skeleton width="100%" height={72} />
    </View>
  </ShimmerProvider>
);

function WeatherDetail({ district }: { district: string }) {
  const t = useT();
  const { colors, radii } = useTheme();
  const w = useService("weather", { district });
  if (w.isError) return <ErrorState onAction={() => void w.refetch()} />;
  return (
    <>
      <WeatherWidget district={district} />
      {w.data ? (
        <>
          <WidgetShell
            title={t("rehber.hourly")}
            icon="Clock"
            source={w.data.source}
            checkedAt={w.data.fetchedAt}
            stale={w.isStale || w.data.stale}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hours}
            >
              {w.data.hourly.slice(0, 24).map((h) => (
                <View
                  key={h.at}
                  style={styles.hour}
                  accessible
                  accessibilityLabel={`${t.clock(h.at)} ${Math.round(h.tempC)}°`}
                >
                  <AppText variant="caption" color="text3">
                    {t.clock(h.at)}
                  </AppText>
                  <Icon name={weatherIcon(h.condition)} size={20} color={colors.text2} />
                  <AppText variant="label">{`${t.number(Math.round(h.tempC))}°`}</AppText>
                  {h.precipProbPct ? (
                    <AppText variant="caption" color="info">{`${h.precipProbPct}%`}</AppText>
                  ) : null}
                </View>
              ))}
            </ScrollView>
          </WidgetShell>
          <WidgetShell
            title={t("rehber.daily")}
            icon="CalendarDays"
            source={w.data.source}
            checkedAt={w.data.fetchedAt}
            stale={w.isStale || w.data.stale}
          >
            <View style={{ gap: 4 }}>
              {w.data.daily.map((x) => (
                <View
                  key={x.date}
                  style={styles.dayRow}
                  accessible
                  accessibilityLabel={`${new Date(`${x.date}T12:00:00`).toLocaleDateString(t.intl, { weekday: "long" })} ${Math.round(x.maxC)}° ${Math.round(x.minC)}°`}
                >
                  <AppText variant="label" style={styles.dayName}>
                    {new Date(`${x.date}T12:00:00`).toLocaleDateString(t.intl, { weekday: "long" })}
                  </AppText>
                  <Icon name={weatherIcon(x.condition)} size={20} color={colors.text2} />
                  <View
                    style={[styles.bar, { backgroundColor: colors.bgSunken, borderRadius: radii.pill }]}
                  />
                  <AppText variant="number">{`${t.number(Math.round(x.maxC))}°`}</AppText>
                  <AppText variant="number" color="text3">{`${t.number(Math.round(x.minC))}°`}</AppText>
                </View>
              ))}
            </View>
          </WidgetShell>
        </>
      ) : null}
    </>
  );
}

function FxDetail() {
  const t = useT();
  const fx = useService("fx");
  if (fx.isError) return <ErrorState onAction={() => void fx.refetch()} />;
  return (
    <>
      <FxWidget rows={3} showGold={false} />
      {fx.data ? (
        <WidgetShell
          title={t("rehber.fx")}
          icon="BadgeTurkishLira"
          source={fx.data.source}
          checkedAt={fx.data.fetchedAt}
          stale={fx.isStale || fx.data.stale}
        >
          <View style={{ gap: 12 }}>
            <View style={styles.head}>
              <AppText variant="caption" color="text3" style={styles.code}>
                {" "}
              </AppText>
              <AppText variant="caption" color="text3" style={styles.col}>
                {t("rehber.buy")}
              </AppText>
              <AppText variant="caption" color="text3" style={styles.col}>
                {t("rehber.sell")}
              </AppText>
            </View>
            {fx.data.rates.map((r) => (
              <View key={r.code} style={styles.fxRow}>
                <AppText variant="label" style={styles.code}>
                  {r.code}
                </AppText>
                <AppText variant="number" style={styles.col}>
                  {r.buy !== null ? formatMoney(r.buy, "TRY", t.intl, 2) : "–"}
                </AppText>
                <AppText variant="number" style={styles.col}>
                  {r.sell !== null ? formatMoney(r.sell, "TRY", t.intl, 2) : "–"}
                </AppText>
                {r.changePct !== null ? (
                  <DeltaChip
                    value={r.changePct}
                    label={`${r.changePct >= 0 ? "+" : ""}${t.number(r.changePct, { maximumFractionDigits: 2 })}%`}
                  />
                ) : null}
              </View>
            ))}
          </View>
        </WidgetShell>
      ) : (
        <Wait />
      )}
    </>
  );
}

const GOLD_KEYS: Record<string, FKey> = {
  gram: "rehber.goldGram",
  ceyrek: "rehber.goldCeyrek",
  yarim: "rehber.goldYarim",
  tam: "rehber.goldTam",
  "ons-usd": "rehber.goldOns",
};

function GoldDetail() {
  const t = useT();
  const g = useService("gold");
  if (g.isError) return <ErrorState onAction={() => void g.refetch()} />;
  if (!g.data) return <Wait />;
  return (
    <WidgetShell
      title={t("rehber.gold")}
      icon="Coins"
      source={g.data.source}
      checkedAt={g.data.fetchedAt}
      stale={g.isStale || g.data.stale}
    >
      <View style={{ gap: 12 }}>
        {g.data.items.map((i) => (
          <View key={i.kind} style={styles.fxRow}>
            <AppText variant="label" style={styles.goldName}>
              {t(GOLD_KEYS[i.kind] ?? "rehber.gold")}
            </AppText>
            <View style={styles.flex}>
              <Figure>
                {i.sell !== null
                  ? i.kind === "ons-usd"
                    ? formatMoney(i.sell, "USD", t.intl, 0)
                    : formatMoney(i.sell, "TRY", t.intl, 0)
                  : "–"}
              </Figure>
              {i.buy !== null ? (
                <AppText
                  variant="caption"
                  color="text3"
                >{`${t("rehber.buy")} ${i.kind === "ons-usd" ? formatMoney(i.buy, "USD", t.intl, 0) : formatMoney(i.buy, "TRY", t.intl, 0)}`}</AppText>
              ) : null}
            </View>
            {i.changePct !== null ? (
              <DeltaChip
                value={i.changePct}
                label={`${i.changePct >= 0 ? "+" : ""}${t.number(i.changePct, { maximumFractionDigits: 2 })}%`}
              />
            ) : null}
          </View>
        ))}
      </View>
    </WidgetShell>
  );
}

function Pharmacies({ district }: { district: string }) {
  const t = useT();
  const { colors, radii } = useTheme();
  const p = useService("pharmacies", { district });
  if (p.isError) return <ErrorState onAction={() => void p.refetch()} />;
  if (!p.data) return <Wait />;
  const items = p.data.items;
  return (
    <WidgetShell
      title={t("rehber.pharmacies")}
      icon="Cross"
      source={p.data.source}
      checkedAt={p.data.fetchedAt}
      stale={p.isStale || p.data.stale}
    >
      <View style={{ gap: 14 }}>
        {p.data.verifiedAt ? (
          <AppText variant="caption" color="text3">
            {t("rehber.verifiedAt", { time: t.relative(p.data.verifiedAt) })}
          </AppText>
        ) : null}
        {items.length === 0 ? (
          <AppText variant="body" color="text2">
            {t("rehber.pharmacyEmpty")}
          </AppText>
        ) : (
          items.map((x) => (
            <View
              key={x.name + x.address}
              style={[styles.pharm, { borderColor: colors.border, borderRadius: radii.md }]}
            >
              <View style={styles.flex}>
                <AppText variant="label">{x.name}</AppText>
                <AppText variant="bodySm" color="text2">
                  {x.address}
                </AppText>
                {x.from && x.to ? (
                  <AppText variant="caption" color="text3">
                    {t("rehber.pharmacyDuty", { from: t.clock(x.from), to: t.clock(x.to) })}
                  </AppText>
                ) : null}
                {x.note ? (
                  <AppText variant="caption" color="text3">
                    {x.note}
                  </AppText>
                ) : null}
              </View>
              <View style={styles.roundRow}>
                {x.phone ? (
                  <RoundButton
                    icon="Phone"
                    label={`${t("f.call")}: ${x.name}`}
                    onPress={() => void openExternal(telUrl(x.phone ?? ""))}
                  />
                ) : null}
                <RoundButton
                  icon="Navigation"
                  label={`${t("f.directions")}: ${x.name}`}
                  onPress={() => void openExternal(mapsUrl(x.lat, x.lon, `${x.name} ${x.address}`))}
                />
              </View>
            </View>
          ))
        )}
        <AppText variant="caption" color="text3">
          {t("rehber.pharmacyVerify")}
        </AppText>
      </View>
    </WidgetShell>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
}: {
  icon: "Phone" | "Navigation";
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      haptic="tap"
      onPress={onPress}
      style={[styles.round, { backgroundColor: colors.brand }]}
    >
      <Icon name={icon} size={20} color="brandContrast" />
    </PressableScale>
  );
}

function Holidays() {
  const t = useT();
  const { colors, radii } = useTheme();
  const h = useService("holidays");
  if (h.isError) return <ErrorState onAction={() => void h.refetch()} />;
  if (!h.data) return <Wait />;
  return (
    <WidgetShell
      title={`${t("rehber.holidays")} ${h.data.year}`}
      icon="CalendarDays"
      source={h.data.source}
      checkedAt={h.data.fetchedAt}
      stale={h.isStale || h.data.stale}
    >
      <View style={{ gap: 12 }}>
        {h.data.items.map((x) => {
          const days = daysUntil(x.date);
          const past = daysUntil(x.endDate ?? x.date) < 0;
          const dt = new Date(`${x.date}T12:00:00`);
          return (
            <View key={x.date + x.nameTr} style={[styles.holiday, { opacity: past ? 0.55 : 1 }]}>
              <View style={[styles.dateBox, { backgroundColor: colors.accentSoft, borderRadius: radii.md }]}>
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
                  {`${t(`rehber.holidayKind.${x.kind}` as FKey)} · ${past ? t("rehber.holidayPast") : days <= 0 ? t("rehber.holidayToday") : t("rehber.holidayIn", { count: days })}`}
                </AppText>
              </View>
            </View>
          );
        })}
      </View>
    </WidgetShell>
  );
}

function Emergency() {
  const t = useT();
  const { colors, radii } = useTheme();
  const e = useService("emergency");
  if (e.isError) return <ErrorState onAction={() => void e.refetch()} />;
  if (!e.data) return <Wait />;
  return (
    <WidgetShell
      title={t("rehber.emergency")}
      icon="Siren"
      source={e.data.source}
      checkedAt={e.data.fetchedAt}
      stale={e.isStale || e.data.stale}
    >
      <View style={{ gap: 10 }}>
        {e.data.items.map((x) => {
          const name = pickName(t.locale, { tr: x.nameTr, en: x.nameEn });
          return (
            <PressableScale
              key={x.key}
              accessibilityRole="button"
              accessibilityLabel={t("rehber.emergencyCall", { name })}
              haptic="tap"
              onPress={() => void openExternal(telUrl(x.number))}
              style={[styles.sos, { borderColor: colors.border, borderRadius: radii.md }]}
            >
              <View style={styles.flex}>
                <AppText variant="label">{name}</AppText>
                {x.note ? (
                  <AppText variant="caption" color="text3">
                    {x.note}
                  </AppText>
                ) : null}
              </View>
              <AppText variant="numberLg" color="breaking">
                {x.number}
              </AppText>
              <Icon name="Phone" size={20} color="breaking" />
            </PressableScale>
          );
        })}
      </View>
    </WidgetShell>
  );
}

function Outages() {
  const t = useT();
  const o = useService("outages");
  if (o.isError) return <ErrorState onAction={() => void o.refetch()} />;
  if (!o.data) return <Wait />;
  return (
    <WidgetShell
      title={t("rehber.outages")}
      icon="PlugZap"
      source={o.data.source}
      checkedAt={o.data.fetchedAt}
      stale={o.isStale || o.data.stale}
    >
      <View style={{ gap: 12 }}>
        {o.data.items.length === 0 ? (
          <AppText variant="body" color="text2">
            {t("rehber.outagesEmpty")}
          </AppText>
        ) : (
          o.data.items.map((x) => (
            <View key={`${x.area}-${x.from}`} style={{ gap: 2 }}>
              <AppText variant="label">{`${t(`rehber.outageKind.${x.kind}` as FKey)} · ${x.area}`}</AppText>
              {x.from ? (
                <AppText variant="caption" color="text3">
                  {`${t.clock(x.from)}${x.to ? ` - ${t.clock(x.to)}` : ""}`}
                </AppText>
              ) : null}
              {x.note ? (
                <AppText variant="bodySm" color="text2">
                  {x.note}
                </AppText>
              ) : null}
            </View>
          ))
        )}
      </View>
    </WidgetShell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hours: { gap: 18, paddingVertical: 2 },
  hour: { alignItems: "center", gap: 6, minWidth: 44 },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  dayName: { width: 96 },
  bar: { flex: 1, height: 4 },
  head: { flexDirection: "row", gap: 12 },
  fxRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  code: { width: 48 },
  col: { flex: 1 },
  goldName: { width: 120 },
  pharm: { borderWidth: 1, padding: 12, gap: 10, flexDirection: "row", alignItems: "center" },
  roundRow: { flexDirection: "row", gap: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  holiday: { flexDirection: "row", alignItems: "center", gap: 12 },
  dateBox: { width: 52, height: 56, alignItems: "center", justifyContent: "center" },
  sos: { borderWidth: 1, padding: 14, gap: 12, flexDirection: "row", alignItems: "center", minHeight: 60 },
});
