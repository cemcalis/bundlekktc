import { glass, nativeColors } from "@ada/tokens";
import { BlurTargetView, BlurView } from "expo-blur";
import { GlassContainer, GlassView } from "expo-glass-effect";
import { LinearGradient } from "expo-linear-gradient";
import {
  type ComponentRef,
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Platform, StyleSheet, View, type ViewProps, type ViewStyle } from "react-native";
import {
  BLUR_INTENSITY,
  type GlassMode,
  type GlassTier,
  LITE_ALPHA,
  useGlassMode,
  useTheme,
  washAlpha,
  withAlpha,
} from "@/theme";

type BlurTarget = RefObject<ComponentRef<typeof View> | null>;

/** Android blur needs a target view to sample; the nearest provider wins. Null = wash only. */
const BlurTargetCtx = createContext<BlurTarget | null>(null);
export const BlurTargetProvider = BlurTargetCtx.Provider;
export const useBlurTarget = () => useContext(BlurTargetCtx);

/**
 * expo-blur reads `blurTarget.current` only on mount, but a lazily mounted scene attaches its target
 * after the bar's BlurView. This returns a key that flips once the target is attached so the BlurView
 * rebinds (Android only; stays 0 elsewhere).
 */
function useTargetBound(target: BlurTarget | null | undefined): number {
  const [bound, setBound] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android" || !target) return;
    setBound(target.current ? 1 : 0);
    if (target.current) return;
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      if (target.current) {
        setBound((b) => b + 1);
        clearInterval(id);
      } else if (n > 40) clearInterval(id);
    }, 100);
    return () => clearInterval(id);
  }, [target]);
  return bound;
}

const registry = new Map<string, BlurTarget>();
/** Stable ref per key (e.g. a tab route name) shared by the scene wrapper and the bar that blurs it. */
export function blurTargetRef(key: string): BlurTarget {
  let r = registry.get(key);
  if (!r) {
    r = { current: null };
    registry.set(key, r);
  }
  return r;
}

/** Marks the content a glass overlay should blur (Android only; transparent pass-through elsewhere). */
export function BlurSource({
  name,
  children,
  style,
}: {
  name: string;
  children: ReactNode;
  style?: ViewStyle;
}) {
  if (Platform.OS !== "android") return <View style={[styles.flex, style]}>{children}</View>;
  return (
    <BlurTargetView ref={blurTargetRef(name)} style={[styles.flex, style]}>
      {children}
    </BlurTargetView>
  );
}

export interface GlassSurfaceProps extends ViewProps {
  /** text (default): AA text on any backdrop; icon: icon-only controls; image: white ink over photos. */
  tier?: GlassTier;
  radius?: number;
  /** Tint of the glass (category / brand colour). */
  tint?: string;
  /** iOS Liquid Glass press response (scale + shimmer). */
  interactive?: boolean;
  intensity?: number;
  /** Floating shadow (bars, players). */
  floating?: boolean;
  /** Hairline specular rim. Default true. */
  rim?: boolean;
  blurTarget?: BlurTarget | null;
  /** Changes when the blur target changes (Android) so the native view rebinds. */
  blurKey?: string;
  /** Override the clip (e.g. only top corners for a sheet). */
  clipStyle?: ViewStyle;
  /**
   * `auto` (default): Liquid Glass / blur, opaque when Android has no blur target (safe over any backdrop).
   * `lite`: for cards on a known Aura backdrop: same, but Android without a target gets the translucent
   * wash alone (no blur) instead of the opaque recipe. `solid`: always opaque (long lists, perf).
   */
  material?: "auto" | "lite" | "solid";
  /** Reading surfaces: Liquid Glass keeps the blur-grade wash so long text stays AA over a bright photo. */
  thick?: boolean;
}

/**
 * The glass primitive. iOS 26: UIGlassEffect (Liquid Glass). Older iOS / Android 12+ / web: blur.
 * Reduce transparency / high contrast / no blur: opaque. A deterministic wash on top keeps text
 * legible whatever is behind (see theme/glass-math.ts and test/glass.test.ts).
 */
export function GlassSurface({
  tier = "text",
  radius,
  tint,
  interactive,
  intensity = BLUR_INTENSITY.bar,
  floating,
  rim = true,
  blurTarget,
  blurKey,
  clipStyle,
  material = "auto",
  thick,
  style,
  children,
  ...rest
}: GlassSurfaceProps) {
  const { colors, radii, scheme, isDark, shadow } = useTheme();
  const resolved = useGlassMode();
  const ctxTarget = useBlurTarget();
  const target = blurTarget ?? ctxTarget;
  const bound = useTargetBound(target);
  // Android can only blur a sibling target; without one (header inside its own scene, modal sheet) use the opaque recipe.
  const blind = resolved === "blur" && Platform.OS === "android" && !target;
  const mode: GlassMode | "lite" =
    material === "solid" ? "solid" : blind ? (material === "lite" ? "lite" : "solid") : resolved;
  const washMode: GlassMode = mode === "lite" ? "blur" : thick && mode === "liquid" ? "blur" : mode;
  const r = radius ?? radii.xl;
  const wash = useMemo(() => {
    const base = tier === "image" ? nativeColors.dark.bg : colors.surfaceRaised;
    return withAlpha(base, mode === "lite" ? LITE_ALPHA[scheme] : washAlpha(washMode, tier, scheme));
  }, [tier, mode, washMode, scheme, colors.surfaceRaised]);
  // Rim: 1 px, lit from the top-start corner and darker at the bottom-end (glass thickness). On a pure white page the
  // lit side is nearly invisible by design; on black and over photos it is the bright edge. Tokens: glass.* (web twin).
  const g = glass[scheme];
  const onPhoto = tier === "image";
  const litEdge = onPhoto
    ? withAlpha(nativeColors.light.surface, 0.34)
    : scheme === "dark"
      ? g.stroke
      : g.edge;
  const darkEdge = onPhoto ? withAlpha(nativeColors.dark.bg, 0.45) : g.shade;
  // Specular sheen: a soft diagonal highlight from the lit corner. Kept faint on photo glass (white ink must stay >= 4.5:1).
  const sheen = onPhoto
    ? withAlpha(nativeColors.light.surface, 0.08)
    : scheme === "dark"
      ? g.specular
      : withAlpha(g.specular, 0.7);
  const clip: ViewStyle = { borderRadius: r, overflow: "hidden", ...clipStyle };
  const outer: ViewStyle = { borderRadius: r, ...shadow(3) };
  const all = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const placement: Record<string, unknown> = {};
  const inner: Record<string, unknown> = floating ? { flexGrow: 1 } : {};
  for (const [k, v] of Object.entries(all)) {
    if (floating && (PLACEMENT as readonly string[]).includes(k)) placement[k] = v;
    else inner[k] = v;
  }
  const fill = inner as ViewStyle;
  const rimStyle: ViewStyle = !rim
    ? {}
    : mode === "solid"
      ? { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border }
      : {
          borderWidth: 1,
          borderColor: g.edge,
          borderTopColor: litEdge,
          borderStartColor: litEdge,
          borderBottomColor: darkEdge,
          borderEndColor: darkEdge,
        };
  const sheenLayer =
    rim && mode !== "solid" ? (
      <LinearGradient
        pointerEvents="none"
        colors={[sheen, "transparent"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.7, y: 0.8 }}
        style={StyleSheet.absoluteFill}
      />
    ) : null;

  let body: ReactNode;
  if (mode === "liquid") {
    body = (
      <GlassView
        {...rest}
        glassEffectStyle={tier === "image" ? "clear" : "regular"}
        tintColor={tint ? withAlpha(tint, 0.28) : undefined}
        isInteractive={interactive}
        colorScheme={isDark ? "dark" : "light"}
        style={[clip, fill, rimStyle]}
      >
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: wash }]} />
        {children}
      </GlassView>
    );
  } else if (mode === "blur") {
    body = (
      <BlurView
        {...rest}
        key={`${blurKey ?? ""}:${bound}`}
        tint={isDark ? "systemChromeMaterialDark" : "systemChromeMaterialLight"}
        intensity={intensity}
        blurMethod={Platform.OS === "android" && target ? "dimezisBlurViewSdk31Plus" : "none"}
        blurTarget={Platform.OS === "android" ? (target ?? undefined) : undefined}
        style={[clip, fill, rimStyle]}
      >
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: wash }]} />
        {sheenLayer}
        {tint ? (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(tint, 0.1) }]}
          />
        ) : null}
        {children}
      </BlurView>
    );
  } else {
    body = (
      <View {...rest} style={[clip, fill, rimStyle, { backgroundColor: wash }]}>
        {tint ? (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(tint, 0.08) }]}
          />
        ) : null}
        {children}
      </View>
    );
  }
  if (!floating) return body;
  return <View style={[outer, placement as ViewStyle]}>{body}</View>;
}

/**
 * Groups glass pieces so iOS 26 can merge/split them (Liquid Glass morphing) when they come within
 * `spacing` points of each other. Plain View elsewhere.
 */
export function GlassGroup({ spacing = 14, style, children, ...rest }: ViewProps & { spacing?: number }) {
  const mode = useGlassMode();
  if (mode === "liquid") {
    return (
      <GlassContainer spacing={spacing} style={style} {...rest}>
        {children}
      </GlassContainer>
    );
  }
  return (
    <View style={style} {...rest}>
      {children}
    </View>
  );
}

/** Pill with white ink for chips and buttons that sit on photos (kicker, bookmark, source count). */
export function GlassChip({
  children,
  style,
  radius,
  ...rest
}: Omit<GlassSurfaceProps, "tier"> & { children: ReactNode }) {
  const { radii } = useTheme();
  return (
    <GlassSurface
      tier="image"
      radius={radius ?? radii.pill}
      intensity={BLUR_INTENSITY.chip}
      rim
      style={[styles.chip, style]}
      {...rest}
    >
      {children}
    </GlassSurface>
  );
}

const PLACEMENT = [
  "flex",
  "flexGrow",
  "flexShrink",
  "alignSelf",
  "width",
  "height",
  "position",
  "start",
  "end",
  "top",
  "bottom",
  "margin",
  "marginHorizontal",
  "marginVertical",
  "marginTop",
  "marginBottom",
  "marginStart",
  "marginEnd",
  "zIndex",
] as const;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, minHeight: 28 },
});
