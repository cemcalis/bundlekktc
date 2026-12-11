import { brand, brandLogo, brandLogoLayout } from "@ada/shared";
import { useEffect, useId } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import Svg, { G, Mask, Path, Rect } from "react-native-svg";
import { useTheme } from "@/theme";

/**
 * Brand logo for the app. Geometry from the generated `brandLogo` (scripts/build-brand-assets.mjs): the symbol is
 * name-independent, the wordmark is outlined from `brand.name`. Colors are theme tokens (dome = brandSoftText,
 * wave = accent, wordmark = text1), so light/dark need no extra assets. Usage rules: docs/BRAND.md.
 */
const S = brandLogo.symbol;
type Tone = "color" | "mono";

function useColors(tone: Tone, mono?: string) {
  const { colors } = useTheme();
  if (tone === "mono") {
    const c = mono ?? colors.text1;
    return { dome: c, wave: c, word: c };
  }
  return { dome: colors.brandSoftText, wave: colors.accent, word: colors.text1 };
}

function Shapes({
  small,
  dome,
  wave,
  id,
  withDome = true,
  withWave = true,
}: {
  small?: boolean;
  dome: string;
  wave: string;
  id: string;
  withDome?: boolean;
  withWave?: boolean;
}) {
  const v = small ? S.small : S.regular;
  return (
    <>
      {withDome ? (
        <>
          <Mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="560">
            <Rect width="512" height="560" fill="white" />
            <Path
              d={S.wave}
              fill="none"
              stroke="black"
              strokeWidth={v.stroke + v.gap * 2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Mask>
          <Path d={S.dome} fill={dome} mask={`url(#${id})`} />
        </>
      ) : null}
      {withWave ? (
        <Path
          d={S.wave}
          fill="none"
          stroke={wave}
          strokeWidth={v.stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}
    </>
  );
}

const cleanId = (raw: string) => `ada${raw.replace(/[^a-zA-Z0-9]/g, "")}`;

export type LogoMarkProps = {
  /** Rendered width in pt; height follows the symbol aspect ratio. */
  size?: number;
  small?: boolean;
  tone?: Tone;
  /** Override the single colour for tone="mono" (a theme color value). */
  color?: string;
  /** Accessible name; omit when the logo sits inside a labelled control (it is then hidden from VoiceOver/TalkBack). */
  label?: string;
  style?: ViewStyle;
};

/** The symbol alone. */
export function LogoMark({ size = 32, small, tone = "color", color, label, style }: LogoMarkProps) {
  const c = useColors(tone, color);
  const id = cleanId(useId());
  const [x, y, w, h] = (small ? S.small : S.regular).bbox;
  return (
    <View
      style={style}
      accessible={Boolean(label)}
      accessibilityRole={label ? "image" : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"}
    >
      <Svg width={size} height={(size * h) / w} viewBox={`${x} ${y} ${w} ${h}`}>
        <Shapes small={small} dome={c.dome} wave={c.wave} id={id} />
      </Svg>
    </View>
  );
}

export type LogoLockupProps = {
  /** Rendered height in pt (the lockup keeps its aspect ratio). */
  height?: number;
  stacked?: boolean;
  tone?: Tone;
  color?: string;
  label?: string;
  style?: ViewStyle;
};

/** Symbol + outlined wordmark (header, onboarding, about). `label=""` hides it from screen readers (inside a labelled header). */
export function LogoLockup({
  height = 28,
  stacked = false,
  tone = "color",
  color,
  label = brand.name,
  style,
}: LogoLockupProps) {
  const c = useColors(tone, color);
  const id = cleanId(useId());
  const lay = brandLogoLayout(stacked);
  return (
    <View
      style={style}
      accessible={Boolean(label)}
      accessibilityRole={label ? "image" : undefined}
      accessibilityLabel={label || undefined}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"}
    >
      <Svg
        width={(height * lay.width) / lay.height}
        height={height}
        viewBox={`0 0 ${lay.width} ${lay.height}`}
      >
        <G transform={`translate(${lay.symbolX} ${lay.symbolY})`}>
          <Shapes dome={c.dome} wave={c.wave} id={id} />
        </G>
        <Path
          transform={`translate(${lay.wordmark.x} ${lay.wordmark.y}) scale(${lay.wordmark.scale})`}
          d={brandLogo.wordmark.d}
          fill={c.word}
        />
      </Svg>
    </View>
  );
}

/**
 * Loading / entrance mark: the dome rises, the swell sweeps in (transform + opacity only, 700-900 ms, native driver).
 * Reduced motion: renders the finished mark immediately.
 */
export function AnimatedLogoMark({ size = 96, tone = "color", color, label, style }: LogoMarkProps) {
  const { reducedMotion } = useTheme();
  const c = useColors(tone, color);
  const id = cleanId(useId());
  const [x, y, w, h] = S.regular.bbox;
  const height = (size * h) / w;
  const rise = useSharedValue(reducedMotion ? 1 : 0);
  const sweep = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => {
    if (reducedMotion) {
      rise.value = 1;
      sweep.value = 1;
      return;
    }
    const ease = Easing.out(Easing.cubic);
    rise.value = withTiming(1, { duration: 700, easing: ease });
    sweep.value = withDelay(140, withTiming(1, { duration: 800, easing: ease }));
  }, [reducedMotion, rise, sweep]);
  const domeStyle = useAnimatedStyle(() => ({
    opacity: rise.value,
    transform: [{ translateY: (1 - rise.value) * height * 0.1 }],
  }));
  const waveStyle = useAnimatedStyle(() => ({
    opacity: sweep.value,
    transform: [{ scaleX: 0.6 + 0.4 * sweep.value }],
  }));
  return (
    <View
      style={[{ width: size, height }, style]}
      accessible={Boolean(label)}
      accessibilityRole={label ? "image" : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"}
    >
      <Animated.View style={[StyleSheet.absoluteFill, domeStyle]}>
        <Svg width={size} height={height} viewBox={`${x} ${y} ${w} ${h}`}>
          <Shapes dome={c.dome} wave={c.wave} id={id} withWave={false} />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, waveStyle]}>
        <Svg width={size} height={height} viewBox={`${x} ${y} ${w} ${h}`}>
          <Shapes dome={c.dome} wave={c.wave} id={`${id}w`} withDome={false} />
        </Svg>
      </Animated.View>
    </View>
  );
}
