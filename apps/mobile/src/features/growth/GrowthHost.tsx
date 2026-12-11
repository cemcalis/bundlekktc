import {
  decidePrompt,
  type GrowthPlatform,
  type GrowthSurface,
  type PromptContext,
  type PromptDecision,
  type PromptTrigger,
} from "@ada/shared";
import { usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { IconName } from "@/components";
import { AppText, Button, Icon, PressableScale, Sheet } from "@/components";
import { pinSupported, requestPin, widgetStatus } from "@/features/widgets/native";
import { useTheme } from "@/theme";
import { getSession, loadSession, subscribeSession } from "./session";
import {
  acceptPrompt,
  dismissPrompt,
  donePrompt,
  getStoryContext,
  isSessionShown,
  loadGrowth,
  markSessionShown,
  noteVisit,
  onGrowth,
  onStoryContext,
  shownPrompt,
  trackPrompt,
} from "./store";
import { type GKey, type GT, useG } from "./strings";
import { surfaceOf } from "./surface";

type Live = PromptDecision & { surface: GrowthSurface; path: string };

const ICON: Record<string, IconName> = {
  widget: "LayoutGrid",
  storyWidget: "Newspaper",
  account: "UserRound",
};

function copyFor(d: PromptDecision, g: GT): { title: string; body: string | null } {
  if (d.id === "account") {
    const sub = d.trigger === "save" || d.trigger === "follow" || d.trigger === "push" ? d.trigger : null;
    const key = (k: string) => `growth.account${sub ? `.${sub}` : ""}.${k}` as GKey;
    return { title: g(key("title")), body: d.variant === "B" ? null : g(key("body")) };
  }
  const base = d.id === "storyWidget" ? "growth.storyWidget" : "growth.widget";
  return { title: g(`${base}.title` as GKey), body: d.variant === "B" ? null : g(`${base}.body` as GKey) };
}

/**
 * Mounts once in the root layout. Records visits, listens for value moments (save / follow / push opt-in) and for the
 * reader scrolling past the first screen, asks the shared engine whether to invite, and shows at most one prompt per
 * session: a bottom sheet after a value moment, a slim card otherwise, a calm one-line note in Kolay mod. Closing
 * snoozes it (3 / 7 / 21 days), "Don't show again" ends it. Nothing here blocks reading.
 */
export function GrowthHost() {
  const g = useG();
  const router = useRouter();
  const path = usePathname();
  const { isSenior } = useTheme();
  const session = useSyncExternalStore(subscribeSession, getSession, getSession);
  const [live, setLive] = useState<Live | null>(null);
  const ctxRef = useRef({ path, easy: isSenior, signedIn: session.signedIn });
  ctxRef.current = { path, easy: isSenior, signedIn: session.signedIn };

  const evaluate = useCallback(async (trigger: PromptTrigger) => {
    if (isSessionShown()) return;
    const c = ctxRef.current;
    const surface = surfaceOf(c.path);
    const platform: GrowthPlatform = Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "web";
    // Android can tell when a widget already exists: stop asking for good.
    if ((widgetStatus()?.widgets ?? 0) > 0) await donePrompt("widget");
    const s = await loadGrowth();
    const story = getStoryContext();
    const ctx: PromptContext = {
      platform,
      surface,
      trigger,
      easy: c.easy,
      native: platform !== "web",
      signedIn: c.signedIn,
      storyHasTimeline: story.hasTimeline,
      pastFirstScreen: story.pastFirstScreen,
      seed: String(s.firstAt),
    };
    const d = decidePrompt(s, ctx, Date.now());
    if (!d) return;
    markSessionShown();
    await shownPrompt(d.id);
    trackPrompt("prompt_shown", { id: d.id, variant: d.variant, placement: d.placement, surface });
    setLive({ ...d, surface, path: c.path });
  }, []);

  // visit: count it, then (after the first screen had time to load) see whether a quiet invitation fits
  useEffect(() => {
    void loadSession();
    void noteVisit();
    const t = setTimeout(() => void evaluate("visit"), 7000);
    return () => clearTimeout(t);
  }, [evaluate]);
  // value moments: wait a beat so the "Saved" toast is seen first
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = onGrowth((trigger) => {
      clearTimeout(t);
      t = setTimeout(() => void evaluate(trigger), 1400);
    });
    return () => {
      clearTimeout(t);
      off();
    };
  }, [evaluate]);
  // reader: invitation only after the first screen was scrolled past
  const wasPast = useRef(false);
  useEffect(
    () =>
      onStoryContext(() => {
        const s = getStoryContext();
        if (s.pastFirstScreen && !wasPast.current) void evaluate(s.hasTimeline ? "timeline" : "read");
        wasPast.current = s.pastFirstScreen;
      }),
    [evaluate],
  );
  // the prompt belongs to the screen it appeared on
  useEffect(() => {
    if (live && live.path !== path) setLive(null);
  }, [live, path]);

  if (!live) return null;
  const close = (never = false) => {
    trackPrompt("prompt_dismiss", live);
    void dismissPrompt(live.id, never);
    setLive(null);
  };
  const accept = () => {
    trackPrompt("prompt_accept", live);
    void acceptPrompt(live.id);
    setLive(null);
    if (live.id === "account") return router.push("/account" as never);
    const kind = live.id === "storyWidget" ? "story" : "top";
    if (Platform.OS === "android" && pinSupported() && requestPin(kind)) return;
    router.push("/widget-guide" as never);
  };
  return (
    <PromptView
      live={live}
      g={g}
      onAccept={accept}
      onLater={() => close(false)}
      onNever={() => close(true)}
      easy={isSenior}
    />
  );
}

function PromptView({
  live,
  g,
  onAccept,
  onLater,
  onNever,
  easy,
}: {
  live: Live;
  g: GT;
  onAccept: () => void;
  onLater: () => void;
  onNever: () => void;
  easy: boolean;
}) {
  const { colors, radii } = useTheme();
  const insets = useSafeAreaInsets();
  const { title, body } = copyFor(live, g);
  const cta: GKey =
    live.id === "account"
      ? "growth.account.cta"
      : live.id === "storyWidget"
        ? "growth.storyWidget.cta"
        : Platform.OS === "android" && pinSupported()
          ? "growth.widget.ctaAndroid"
          : "growth.widget.cta";
  const icon = ICON[live.id] ?? "Info";

  if (live.placement === "sheet") {
    return (
      <Sheet visible onClose={onLater} title={title} maxHeightRatio={0.6}>
        <View style={styles.sheet}>
          {body ? (
            <AppText variant="body" color="text2">
              {body}
            </AppText>
          ) : null}
          <Button block label={g(cta)} onPress={onAccept} />
          <Button block variant="secondary" label={g("growth.later")} onPress={onLater} />
          <Button variant="ghost" label={g("growth.never")} onPress={onNever} />
          <AppText variant="caption" color="text3">
            {g("growth.findLater")}
          </AppText>
        </View>
      </Sheet>
    );
  }

  const note = live.placement === "note";
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Animated.View
        entering={easy ? undefined : FadeInDown.duration(220)}
        exiting={easy ? undefined : FadeOutDown.duration(140)}
        pointerEvents="box-none"
        style={[styles.dock, { bottom: insets.bottom + 92 }]}
      >
        <View
          accessible={false}
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg },
            note ? styles.note : null,
          ]}
        >
          <View style={styles.cardHead}>
            {note ? null : (
              <View style={[styles.icon, { backgroundColor: colors.brandSoft }]}>
                <Icon name={icon} size={20} color={colors.brand} />
              </View>
            )}
            <View style={styles.flex}>
              <AppText variant="label">{title}</AppText>
              {body && !note ? (
                <AppText variant="caption" color="text2">
                  {body}
                </AppText>
              ) : null}
            </View>
          </View>
          <View style={styles.actions}>
            <Button label={g(cta)} onPress={onAccept} />
            <TextLink label={g("growth.later")} onPress={onLater} />
            <View style={styles.flex} />
            <TextLink label={g("growth.never")} onPress={onNever} muted />
          </View>
        </View>
      </Animated.View>
    </View>
  );
}
function TextLink({ label, onPress, muted }: { label: string; onPress: () => void; muted?: boolean }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.link}
    >
      <AppText variant="labelSm" color={muted ? "text3" : "brand"}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 10 },
  flex: { flex: 1 },
  sheet: { gap: 10, paddingBottom: 12 },
  dock: { position: "absolute", start: 12, end: 12 },
  card: { borderWidth: 1, padding: 12, gap: 8 },
  note: { padding: 10 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", alignItems: "center", gap: 4 },
});
