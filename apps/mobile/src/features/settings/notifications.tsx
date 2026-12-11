import { LIMITS, MAIN_DISTRICTS, placeName } from "@ada/shared";
import { useQueryClient } from "@tanstack/react-query";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Switch, TextInput, View } from "react-native";
import { AppText, Button, Chip, Icon, type IconName, Sheet, useToast } from "@/components";
import { ensureDevice, useDeviceState, useTopics } from "@/data";
import { useNav } from "@/features/common/nav";
import { pushApi } from "@/features/push/client";
import { pushKeys, usePushSettings, useUnreadCount, useUpdatePushSettings } from "@/features/push/hooks";
import { PushPrimer } from "@/features/push/Primer";
import { enablePush, hasPushToken, isExpoGo, pushPermission, pushSupported } from "@/features/push/push";
import { useT } from "@/features/strings";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";
import { Block, Group, NavRow } from "./ui";

type Tier = "breaking" | "important" | "digest";
const FROM = ["21:00", "22:00", "23:00", "00:00"];
const TO = ["06:00", "07:00", "08:00", "09:00"];
const TIERS: { key: Tier; icon: IconName; label: string; hint: string }[] = [
  { key: "breaking", icon: "Siren", label: "push.set.breaking", hint: "push.set.breakingHint" },
  { key: "important", icon: "BellRing", label: "push.set.important", hint: "push.set.importantHint" },
  { key: "digest", icon: "Newspaper", label: "push.set.digest", hint: "push.set.digestHint" },
];

/** One big, plain-language switch: 64 pt row, icon, label, one-line hint (readable without explanation). */
function BigSwitch({
  icon,
  label,
  hint,
  value,
  onChange,
  first,
  tone = "brand",
}: {
  icon: IconName;
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
  first?: boolean;
  tone?: "brand" | "breaking";
}) {
  const { colors } = useTheme();
  const soft = tone === "breaking" ? colors.breakingSoft : colors.brandSoft;
  return (
    <Block first={first}>
      <View style={styles.bigRow}>
        <View style={[styles.bubble, { backgroundColor: soft }]}>
          <Icon name={icon} size={22} color={tone === "breaking" ? "breaking" : "brandSoftText"} />
        </View>
        <View style={styles.flex}>
          <AppText variant="lead">{label}</AppText>
          <AppText variant="bodySm" color="text2">
            {hint}
          </AppText>
        </View>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ true: colors.brand, false: colors.borderStrong }}
          thumbColor={colors.brandContrast}
          accessibilityLabel={label}
        />
      </View>
    </Block>
  );
}

function PlainSwitch({
  label,
  hint,
  value,
  onChange,
  first,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  first?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Block first={first}>
      <View style={styles.bigRow}>
        <View style={styles.flex}>
          <AppText variant="body">{label}</AppText>
          {hint ? (
            <AppText variant="caption" color="text3">
              {hint}
            </AppText>
          ) : null}
        </View>
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ true: colors.brand, false: colors.borderStrong }}
          thumbColor={colors.brandContrast}
          accessibilityLabel={label}
        />
      </View>
    </Block>
  );
}

/** Pick-list sheet for topics / districts: wrap of choice chips, saved on every tap. */
function ChooseSheet({
  visible,
  title,
  options,
  selected,
  onToggle,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: { id: string; label: string }[];
  selected: string[];
  onToggle: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      footer={<Button label={t("push.set.done")} onPress={onClose} />}
    >
      <View style={styles.chips}>
        {options.map((o) => (
          <Chip
            key={o.id}
            label={o.label}
            selected={selected.includes(o.id)}
            onPress={() => onToggle(o.id)}
          />
        ))}
      </View>
    </Sheet>
  );
}

/** Notification settings: three big switches, topic and district lists, quiet hours, sound, test-device code. */
export function NotificationsSection() {
  const t = useT();
  const { locale } = useI18n();
  const { colors, radii } = useTheme();
  const toast = useToast();
  const nav = useNav();
  const qc = useQueryClient();
  const { hasDevice } = useDeviceState();
  const settings = usePushSettings();
  const s = settings.data ?? {
    breaking: false,
    important: false,
    digest: false,
    districtAlerts: false,
    sound: true,
    topics: [],
    districts: [],
    maxPerDay: LIMITS.maxPushPerDay,
    quietHours: { enabled: true, from: "23:00", to: "07:00" },
  };
  const update = useUpdatePushSettings(() => toast.show({ message: t("push.set.saveError") }));
  const unread = useUnreadCount().data ?? 0;
  const topics = useTopics().data?.items;
  const [perm, setPerm] = useState<"granted" | "denied" | "undetermined">("undetermined");
  const [primer, setPrimer] = useState<Tier | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState<"topics" | "districts" | null>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    void pushPermission().then(setPerm);
  }, []);

  const apply = useCallback(
    async (patch: Parameters<typeof update.mutate>[0]) => {
      if (!hasDevice) await ensureDevice();
      update.mutate(patch);
    },
    [hasDevice, update],
  );

  const turnOn = async (tier: Tier) => {
    if (isExpoGo) return void toast.show({ message: t("settings.notif.expoGo") });
    if (perm === "granted" && (await hasPushToken())) return void apply({ [tier]: true });
    setPrimer(tier);
  };
  const toggle = (tier: Tier, on: boolean) => {
    if (on) void turnOn(tier);
    else void apply({ [tier]: false });
  };
  const allow = async () => {
    if (!primer) return;
    setBusy(true);
    const r = await enablePush((k) => t(k as never));
    setBusy(false);
    const tier = primer;
    setPrimer(null);
    if (r === "denied") {
      setPerm("denied");
      return;
    }
    if (r !== "enabled") return void toast.show({ message: t("settings.notif.failed") });
    setPerm("granted");
    toast.show({ message: t("settings.notif.registered") });
    await apply({ [tier]: true });
  };

  const toggleIn = (key: "topics" | "districts", id: string) => {
    const cur = s[key];
    void apply({ [key]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  };
  const pair = async () => {
    try {
      await ensureDevice();
      const r = await pushApi.pair(code.trim());
      setCode("");
      void qc.invalidateQueries({ queryKey: pushKeys.settings() });
      toast.show({ message: t("push.set.pairOk", { label: r.label }) });
    } catch {
      toast.show({ message: t("push.set.pairFail") });
    }
  };

  const topicOptions = useMemo(
    () =>
      (topics ?? [])
        .filter((x) => x.kind === "theme" || x.kind === "place")
        .slice(0, 40)
        .map((x) => ({ id: x.slug, label: x.name })),
    [topics],
  );
  const districtOptions = useMemo(
    () => MAIN_DISTRICTS.map((d) => ({ id: d.id, label: placeName(locale, d) })),
    [locale],
  );
  const count = (n: number) => (n === 0 ? t("push.set.none") : t("push.set.count", { count: n }));
  const limits = Array.from({ length: LIMITS.maxPushPerDay }, (_, i) => i + 1);

  return (
    <View style={styles.stack}>
      <Group title={t("push.set.title")}>
        <NavRow
          first
          icon="Bell"
          label={t("push.inbox.open")}
          hint={unread > 0 ? t("push.inbox.unread", { count: unread }) : t("push.inbox.openHint")}
          onPress={() => nav.router.push("/inbox" as never)}
        />
        {TIERS.map((x) => (
          <BigSwitch
            key={x.key}
            icon={x.icon}
            tone={x.key === "breaking" ? "breaking" : "brand"}
            label={t(x.label as never)}
            hint={t(x.hint as never)}
            value={s[x.key]}
            onChange={(v) => toggle(x.key, v)}
          />
        ))}
        {perm === "denied" && pushSupported && !isExpoGo ? (
          <Block>
            <AppText variant="body" color="warning">
              {t("push.set.off")}. {t("push.set.offBody")}
            </AppText>
            <Button
              variant="secondary"
              label={t("push.set.openSettings")}
              onPress={() => void Linking.openSettings()}
            />
          </Block>
        ) : null}
        {isExpoGo ? (
          <Block>
            <AppText variant="caption" color="text3">
              {t("settings.notif.expoGo")}
            </AppText>
          </Block>
        ) : null}
      </Group>

      <Group title={t("push.set.forYou")}>
        <NavRow
          first
          icon="Layers"
          label={t("push.set.topics")}
          hint={s.topics.length ? count(s.topics.length) : t("push.set.topicsHint")}
          onPress={() => setSheet("topics")}
        />
        <NavRow
          icon="MapPin"
          label={t("push.set.districts")}
          hint={s.districts.length ? count(s.districts.length) : t("push.set.districtsHint")}
          onPress={() => setSheet("districts")}
        />
      </Group>

      <Group title={t("push.set.when")}>
        <PlainSwitch
          first
          label={t("push.set.quiet")}
          hint={t("push.set.quietHint", { from: s.quietHours.from, to: s.quietHours.to })}
          value={s.quietHours.enabled}
          onChange={(v) => void apply({ quietHours: { enabled: v } })}
        />
        {s.quietHours.enabled ? (
          <Block>
            <AppText variant="caption" color="text3">
              {t("push.set.from")}
            </AppText>
            <View style={styles.chips}>
              {FROM.map((h) => (
                <Chip
                  key={h}
                  label={h}
                  selected={s.quietHours.from === h}
                  onPress={() => void apply({ quietHours: { from: h } })}
                />
              ))}
            </View>
            <AppText variant="caption" color="text3">
              {t("push.set.to")}
            </AppText>
            <View style={styles.chips}>
              {TO.map((h) => (
                <Chip
                  key={h}
                  label={h}
                  selected={s.quietHours.to === h}
                  onPress={() => void apply({ quietHours: { to: h } })}
                />
              ))}
            </View>
          </Block>
        ) : null}
        <PlainSwitch
          label={t("push.set.sound")}
          hint={t("push.set.soundHint")}
          value={s.sound}
          onChange={(v) => void apply({ sound: v })}
        />
        <Block>
          <AppText variant="body">{t("push.set.limit", { count: s.maxPerDay })}</AppText>
          <AppText variant="caption" color="text3">
            {t("push.set.limitHint")}
          </AppText>
          <View style={styles.chips}>
            {limits.map((n) => (
              <Chip
                key={n}
                label={String(n)}
                selected={s.maxPerDay === n}
                onPress={() => void apply({ maxPerDay: n })}
              />
            ))}
          </View>
        </Block>
      </Group>

      <Group title={t("push.set.pair")}>
        <Block first>
          <AppText variant="caption" color="text3">
            {t("push.set.pairHint")}
          </AppText>
          <View style={styles.pairRow}>
            <TextInput
              value={code}
              onChangeText={(v) =>
                setCode(
                  v
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                    .slice(0, 6),
                )
              }
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={6}
              accessibilityLabel={t("push.set.pair")}
              placeholder="ABC123"
              placeholderTextColor={colors.text3}
              style={[
                styles.codeInput,
                {
                  borderColor: colors.borderStrong,
                  color: colors.text1,
                  backgroundColor: colors.bgSunken,
                  borderRadius: radii.md,
                },
              ]}
            />
            <Button
              variant="secondary"
              label={t("push.set.pairAction")}
              disabled={code.length !== 6}
              onPress={() => void pair()}
            />
          </View>
        </Block>
      </Group>

      <PushPrimer
        visible={primer !== null}
        maxPerDay={s.maxPerDay}
        busy={busy}
        onAllow={() => void allow()}
        onLater={() => setPrimer(null)}
      />
      <ChooseSheet
        visible={sheet === "topics"}
        title={t("push.set.topics")}
        options={topicOptions}
        selected={s.topics}
        onToggle={(id) => toggleIn("topics", id)}
        onClose={() => setSheet(null)}
      />
      <ChooseSheet
        visible={sheet === "districts"}
        title={t("push.set.districts")}
        options={districtOptions}
        selected={s.districts}
        onToggle={(id) => toggleIn("districts", id)}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 28 },
  flex: { flex: 1, gap: 2 },
  bigRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 56 },
  bubble: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pairRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  codeInput: {
    flex: 1,
    minHeight: 48,
    fontSize: 20,
    letterSpacing: 4,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
});
