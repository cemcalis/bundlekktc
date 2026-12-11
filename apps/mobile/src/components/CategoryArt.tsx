import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { type LayoutChangeEvent, StyleSheet, View, type ViewStyle } from "react-native";
import Svg, { Circle, Ellipse, G, Line, Path, Polyline, Rect } from "react-native-svg";
import { useTheme } from "@/theme";
import { Icon } from "./Icon";
import type { IconName } from "./icons";

const ICONS: Record<string, IconName> = {
  gundem: "Newspaper",
  siyaset: "Landmark",
  ekonomi: "TrendingUp",
  spor: "Trophy",
  teknoloji: "Cpu",
  yasam: "Coffee",
  magazin: "Clapperboard",
  dunya: "Globe",
};

/** Decorative pattern per category (DESIGN section 8), drawn in white at 12-28 percent opacity. */
function Pattern({ category, ink }: { category: string; ink: string }) {
  const stroke = { stroke: ink, fill: "none", strokeWidth: 1.2 } as const;
  switch (category) {
    case "siyaset": // stripes
      return (
        <G opacity={0.14}>
          {Array.from({ length: 12 }, (_, i) => (
            <Rect key={i} x={i * 9 - 2} y={0} width={4} height={100} fill={ink} />
          ))}
        </G>
      );
    case "ekonomi": // price line
      return (
        <G opacity={0.28}>
          <Polyline points="0,78 14,70 26,74 40,56 54,60 68,38 82,44 100,20" {...stroke} strokeWidth={1.8} />
          {[
            [40, 56],
            [68, 38],
            [100, 20],
          ].map(([x, y]) => (
            <Circle key={`${x}`} cx={x} cy={y} r={2.2} fill={ink} />
          ))}
          <Line x1={0} y1={90} x2={100} y2={90} {...stroke} strokeWidth={0.6} />
        </G>
      );
    case "spor": // diagonals
      return (
        <G opacity={0.16}>
          {Array.from({ length: 14 }, (_, i) => (
            <Line key={i} x1={i * 14 - 40} y1={100} x2={i * 14 + 20} y2={0} {...stroke} strokeWidth={3} />
          ))}
        </G>
      );
    case "teknoloji": // circuit
      return (
        <G opacity={0.2}>
          <Path d="M0 24 H28 L38 34 H70 L80 24 H100" {...stroke} />
          <Path d="M0 60 H18 L30 72 H58 L66 64 H100" {...stroke} />
          <Path d="M20 100 V84 L32 72" {...stroke} />
          <Path d="M70 0 V14 L80 24" {...stroke} />
          {[
            [28, 24],
            [70, 34],
            [18, 60],
            [58, 72],
            [80, 24],
          ].map(([x, y]) => (
            <Circle key={`${x}-${y}`} cx={x} cy={y} r={2.2} fill={ink} />
          ))}
        </G>
      );
    case "yasam": // waves
      return (
        <G opacity={0.2}>
          {[20, 38, 56, 74, 92].map((y) => (
            <Path
              key={y}
              d={`M-5 ${y} Q 7 ${y - 8} 20 ${y} T 45 ${y} T 70 ${y} T 95 ${y} T 120 ${y}`}
              {...stroke}
              strokeWidth={1.6}
            />
          ))}
        </G>
      );
    case "magazin": // dots
      return (
        <G opacity={0.22}>
          {Array.from({ length: 6 }, (_, r) =>
            Array.from({ length: 6 }, (_, c) => (
              <Circle key={`${r}-${c}`} cx={10 + c * 16 + (r % 2) * 8} cy={10 + r * 16} r={2} fill={ink} />
            )),
          )}
        </G>
      );
    case "dunya": // meridians
      return (
        <G opacity={0.2}>
          <Circle cx={74} cy={64} r={46} {...stroke} />
          <Ellipse cx={74} cy={64} rx={20} ry={46} {...stroke} />
          <Ellipse cx={74} cy={64} rx={38} ry={46} {...stroke} />
          <Line x1={28} y1={64} x2={120} y2={64} {...stroke} />
          <Path d="M32 44 Q74 54 116 44 M32 84 Q74 74 116 84" {...stroke} />
        </G>
      );
    default: // gundem: ripples
      return (
        <G opacity={0.22}>
          {[18, 32, 46, 60, 74].map((r) => (
            <Circle key={r} cx={78} cy={70} r={r} {...stroke} />
          ))}
        </G>
      );
  }
}

export interface CategoryArtProps {
  category: string;
  style?: ViewStyle;
  /** Hide the centre icon (tiny thumbnails). */
  noIcon?: boolean;
}

/**
 * Generative fallback art for stories without an image: category gradient + pattern + Lucide icon
 * (46 percent of the short side, stroke 1.1). Same look as web and the social cards.
 */
export function CategoryArt({ category, style, noIcon }: CategoryArtProps) {
  const { category: tone } = useTheme();
  const t = tone(category);
  const [short, setShort] = useState(0);
  const onLayout = (e: LayoutChangeEvent) =>
    setShort(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height));
  return (
    <View
      onLayout={onLayout}
      style={[styles.root, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <LinearGradient
        colors={[t.grad[0], t.grad[1]]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
        <Pattern category={category} ink={t.on} />
      </Svg>
      {!noIcon && short > 0 ? (
        <View style={styles.center} pointerEvents="none">
          <View style={{ opacity: 0.46 }}>
            <Icon
              name={ICONS[category] ?? "Newspaper"}
              size={Math.round(short * 0.46)}
              color={t.on}
              strokeWidth={1.1}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { overflow: "hidden", width: "100%", height: "100%" },
  center: {
    position: "absolute",
    top: 0,
    bottom: 0,
    start: 0,
    end: 0,
    alignItems: "center",
    justifyContent: "center",
  },
});
