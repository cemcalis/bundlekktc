import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme";
import { AppText } from "./AppText";
import { PressableScale } from "./Pressable";

export interface ToastOptions {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** ms, default 4000 */
  duration?: number;
}

interface ToastApi {
  show: (o: ToastOptions) => void;
  hide: () => void;
}
const Ctx = createContext<ToastApi | null>(null);

/** Extra bottom space reserved by app chrome (tab bar + mini-player). Tab layout sets it. */
const ChromeCtx = createContext({ bottom: 0, set: (_n: number) => {} });
export const useChromeInsets = () => useContext(ChromeCtx);

export function ChromeInsetsProvider({ children }: { children: ReactNode }) {
  const [bottom, set] = useState(0);
  const v = useMemo(() => ({ bottom, set }), [bottom]);
  return <ChromeCtx.Provider value={v}>{children}</ChromeCtx.Provider>;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastOptions & { id: number }) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    setToast(null);
  }, []);
  const show = useCallback((o: ToastOptions) => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ ...o, id: Date.now() });
    AccessibilityInfo.announceForAccessibility(o.message);
    timer.current = setTimeout(() => setToast(null), o.duration ?? 4000);
  }, []);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const api = useMemo(() => ({ show, hide }), [show, hide]);
  return (
    <Ctx.Provider value={api}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDismiss={hide} /> : null}
    </Ctx.Provider>
  );
}

function ToastView({ toast, onDismiss }: { toast: ToastOptions; onDismiss: () => void }) {
  const { colors, radii, shadow, motion, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const { bottom } = useChromeInsets();
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = reducedMotion
      ? withTiming(1, { duration: motion.duration.fast })
      : withSpring(1, motion.spring.pill);
  }, [p, reducedMotion, motion]);
  const style = useAnimatedStyle(() => ({
    opacity: Math.min(1, p.value * 1.4),
    transform: [{ translateY: reducedMotion ? 0 : (1 - p.value) * 16 }],
  }));
  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { bottom: bottom + Math.max(insets.bottom, 8) + 12 }]}
    >
      <Animated.View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: colors.text1, borderRadius: radii.md, ...shadow(3) }, style]}
      >
        <AppText variant="bodySm" color="bg" style={styles.msg}>
          {toast.message}
        </AppText>
        {toast.actionLabel ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={toast.actionLabel}
            onPress={() => {
              toast.onAction?.();
              onDismiss();
            }}
            style={styles.action}
          >
            <AppText variant="label" color="bg" style={styles.actionText}>
              {toast.actionLabel}
            </AppText>
          </PressableScale>
        ) : null}
      </Animated.View>
    </View>
  );
}

export function useToast(): ToastApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useToast must be used inside <ToastProvider>");
  return v;
}

const styles = StyleSheet.create({
  host: { position: "absolute", start: 16, end: 16, alignItems: "center" },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingStart: 16,
    paddingEnd: 8,
    maxWidth: 560,
    minHeight: 48,
  },
  msg: { flexShrink: 1 },
  actionText: { textDecorationLine: "underline" },
  action: { paddingHorizontal: 10, minHeight: 44, justifyContent: "center" },
});
