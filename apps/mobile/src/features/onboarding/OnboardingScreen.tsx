import { brand, LOCALES } from "@ada/shared";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { PixelRatio, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Aura, Button, ContentColumn, GlassSurface, Icon, useGutter } from "@/components";
import { LogoLockup, LogoMark } from "@/components/brand";
import { useToggleFollow } from "@/data";
import { catalogApi } from "@/features/catalog/client";
import { FKEYS } from "@/features/common/keys";
import { markSessionShown } from "@/features/growth/store";
import { useG } from "@/features/growth/strings";
import { WidgetHowTo } from "@/features/growth/WidgetHowTo";
import { enablePush, pushSupported } from "@/features/push/push";
import { useST } from "@/features/settings/senior-strings";
import { SwitchRow } from "@/features/settings/ui";
import { useT } from "@/features/strings";
import { Hero3DStill } from "@/features/visual3d/Hero3DStill";
import { pinSupported, requestPin } from "@/features/widgets/native";
import { writeJson } from "@/lib/storage";
import { shouldSuggestSenior, useTheme } from "@/theme";
import { InterestChips, MAX_INTERESTS } from "./InterestChips";

/**
 * First run, the shortest honest flow (no account, every step skippable):
 *  1. language + Kolay mod ("Yazıları büyüt, ekranı sadeleştir"), 2. three to five interests,
 *  3. notifications with a plain explanation, 4. two optional extras (home screen widget, free account). Region defaults to KKTC and the district is asked later in
 *  context (feed header / Settings), so nobody fills forms before seeing news.
 */
const STEPS = ["welcome", "interests", "notifs", "extras"] as const;
type Step = (typeof STEPS)[number];

export default function OnboardingScreen() {
  const st = useST();
  const g = useG();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  const { colors, senior, setSenior, isSenior } = useTheme();
  const toggleFollow = useToggleFollow();
  const [i, setI] = useState(0);
  const [picks, setPicks] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const step: Step = STEPS[i] ?? "welcome";
  const last = i === STEPS.length - 1;
  const suggest = shouldSuggestSenior(PixelRatio.getFontScale());

  // Large system text on first launch: offer Kolay mod already switched on (the user can switch it off right here).
  useEffect(() => {
    if (suggest) setSenior({ enabled: true });
  }, [suggest, setSenior]);

  const finish = async (then?: "/account") => {
    await writeJson(FKEYS.onboarded, true);
    markSessionShown(); // no invitation on top of the first screen they see
    router.replace("/");
    if (then) setTimeout(() => router.push(then as never), 0);
  };
  const advance = () => setI((n) => Math.min(n + 1, STEPS.length - 1));
  const saveInterests = async () => {
    const cats = picks.filter((x) => x.startsWith("cat:")).map((x) => x.slice(4));
    const chips = picks.filter((x) => !x.startsWith("cat:"));
    try {
      if (chips.length > 0) await catalogApi.onboarding({ interests: chips, packageIds: [] });
      for (const ref of cats) toggleFollow.mutate({ kind: "category", ref, follow: true });
    } catch {
      /* offline first run: the Store offers the same choices later */
    }
  };
  const next = async () => {
    if (step === "interests") void saveInterests();
    if (last) return finish();
    setI(i + 1);
  };
  const allowNotifs = async () => {
    setBusy(true);
    const r = await enablePush((k) => st(k as never));
    setBusy(false);
    if (r === "enabled") {
      setNote(st("ob.notifDone"));
      setTimeout(advance, 900);
    } else if (r === "failed") {
      setNote(st("ob.notifFailed"));
      setTimeout(advance, 2200);
    } else if (r === "denied") setNote(st("ob.notifDenied"));
    else advance();
  };

  const head = (title: string, body: string) => (
    <View style={styles.head}>
      <AppText variant="h1" accessibilityRole="header">
        {title}
      </AppText>
      <AppText variant="body" color="text2">
        {body}
      </AppText>
    </View>
  );

  return (
    <View
      style={[
        styles.flex,
        { backgroundColor: colors.bg, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 },
      ]}
    >
      <Aura />
      <View style={[styles.top, { paddingHorizontal: gutter }]}>
        <AppText variant="labelSm" color="text3">
          {t("onb.step", { current: i + 1, total: STEPS.length })}
        </AppText>
        <Button variant="ghost" label={st("ob.skip")} onPress={() => void finish()} />
      </View>
      <View
        style={[styles.dots, { paddingHorizontal: gutter }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {STEPS.map((s, n) => (
          <View key={s} style={[styles.dot, { backgroundColor: n <= i ? colors.brand : colors.bgSunken }]} />
        ))}
      </View>
      <ContentColumn style={styles.flex}>
        <Animated.View
          key={step}
          entering={isSenior ? undefined : FadeIn.duration(220)}
          exiting={isSenior ? undefined : FadeOut.duration(120)}
          style={[styles.body, { paddingHorizontal: gutter }]}
        >
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
          >
            {step === "welcome" ? (
              <>
                <LogoLockup height={36} label={brand.name} />
                <Hero3DStill />
                {head(st("ob.welcome"), st("ob.welcomeBody"))}
                <View style={styles.langs} accessibilityRole="radiogroup">
                  {LOCALES.map((l) => {
                    const on = (st.preference === "auto" ? st.locale : st.preference) === l.code;
                    return (
                      <Pressable
                        key={l.code}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                        onPress={() => st.setLocale(l.code)}
                        style={[
                          styles.lang,
                          {
                            borderColor: on ? colors.brand : colors.border,
                            backgroundColor: on ? colors.brandSoft : colors.surface,
                          },
                        ]}
                      >
                        <AppText variant="label" color={on ? "brandSoftText" : "text1"}>
                          {l.nativeName}
                        </AppText>
                        {on ? <Icon name="Check" size={20} color={colors.brand} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
                <View style={[styles.easy, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <SwitchRow
                    first
                    label={st("ob.easyTitle")}
                    hint={suggest ? `${st("ob.easyBody")}. ${st("ob.easySuggest")}` : st("ob.easyBody")}
                    value={senior.enabled}
                    onChange={(enabled) => setSenior({ enabled })}
                  />
                </View>
              </>
            ) : null}
            {step === "interests" ? (
              <>
                {head(st("ob.interestsTitle"), st("ob.interestsBody"))}
                <InterestChips value={picks} onChange={setPicks} />
                <AppText variant="caption" color="text3" accessibilityLiveRegion="polite">
                  {st("ob.pickedCount", { count: `${picks.length}/${MAX_INTERESTS}` })}
                </AppText>
              </>
            ) : null}
            {step === "notifs" ? (
              <>
                <GlassSurface radius={24} tint={colors.brand} style={styles.hero}>
                  <Icon name="BellRing" size={34} color={colors.brand} />
                </GlassSurface>
                {head(st("ob.notifTitle"), st("ob.notifBody", { max: 3 }))}
                <View
                  accessible
                  accessibilityLabel={`${st("ob.sampleLabel")}: ${st("ob.sampleTitle")}. ${st("ob.sampleBody")}`}
                  style={[styles.sample, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <View style={[styles.sampleIcon, { backgroundColor: colors.brandSoft }]}>
                    <LogoMark size={26} small />
                  </View>
                  <View style={styles.flex}>
                    <AppText variant="caption" color="text2">
                      {brand.name} · {st("ob.sampleLabel")}
                    </AppText>
                    <AppText variant="label">{st("ob.sampleTitle")}</AppText>
                    <AppText variant="body" color="text1">
                      {st("ob.sampleBody")}
                    </AppText>
                  </View>
                </View>
                {note ? (
                  <AppText variant="body" color="text1" accessibilityLiveRegion="polite">
                    {note}
                  </AppText>
                ) : null}
              </>
            ) : null}
            {step === "extras" ? (
              <>
                {head(g("growth.ob.title"), g("growth.ob.body"))}
                {Platform.OS === "ios" ? <WidgetHowTo /> : null}
                <View style={[styles.extra, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Icon name="LayoutGrid" size={22} color={colors.brand} />
                  <View style={styles.flex}>
                    <AppText variant="label">{g("growth.ob.widgetTitle")}</AppText>
                    <AppText variant="caption" color="text2">
                      {g("growth.ob.widgetBody")}
                    </AppText>
                  </View>
                  {Platform.OS === "android" && pinSupported() ? (
                    <Button
                      label={g("growth.widget.ctaAndroid")}
                      variant="secondary"
                      onPress={() => requestPin("top")}
                    />
                  ) : null}
                </View>
                <View style={[styles.extra, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Icon name="UserRound" size={22} color={colors.brand} />
                  <View style={styles.flex}>
                    <AppText variant="label">{g("growth.ob.accountTitle")}</AppText>
                    <AppText variant="caption" color="text2">
                      {g("growth.ob.accountBody")}
                    </AppText>
                  </View>
                  <Button
                    label={g("growth.account.cta")}
                    variant="secondary"
                    onPress={() => void finish("/account")}
                  />
                </View>
                <AppText variant="caption" color="text3">
                  {g("growth.findLater")}
                </AppText>
              </>
            ) : null}
          </ScrollView>
        </Animated.View>
      </ContentColumn>
      <ContentColumn>
        <View style={[styles.footer, { paddingHorizontal: gutter }]}>
          {step === "notifs" ? (
            <>
              {pushSupported ? (
                <Button block label={st("ob.notifYes")} loading={busy} onPress={() => void allowNotifs()} />
              ) : null}
              <Button
                block
                variant={pushSupported ? "secondary" : "primary"}
                label={pushSupported ? st("ob.notifNo") : st("ob.next")}
                onPress={advance}
              />
            </>
          ) : step === "extras" ? (
            <>
              <Button block label={st("ob.start")} onPress={() => void finish()} />
              <Button block variant="ghost" label={g("growth.ob.skip")} onPress={() => void finish()} />
            </>
          ) : (
            <Button block label={st("ob.next")} onPress={() => void next()} />
          )}
        </View>
      </ContentColumn>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { gap: 18, paddingBottom: 16 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  dots: { flexDirection: "row", gap: 6, marginTop: 4 },
  dot: { flex: 1, height: 6, borderRadius: 3 },
  body: { flex: 1, paddingTop: 20 },
  head: { gap: 8 },
  hero: { width: 72, height: 72, alignItems: "center", justifyContent: "center" },
  langs: { gap: 10 },
  lang: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    borderWidth: 1.5,
    borderRadius: 16,
  },
  easy: { borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  extra: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderRadius: 16,
  },
  sample: { flexDirection: "row", gap: 12, padding: 14, borderWidth: 1, borderRadius: 20 },
  sampleIcon: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  footer: { gap: 8, paddingTop: 12 },
});
