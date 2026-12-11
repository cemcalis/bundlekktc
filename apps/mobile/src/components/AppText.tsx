import type { TypeRole } from "@ada/tokens";
import { Text as RNText, type TextProps } from "react-native";
import { usePrefs } from "@/data/prefs";
import { useI18n } from "@/i18n";
import { useTheme } from "@/theme";

const HEADLINE_ROLES: ReadonlySet<TypeRole> = new Set([
  "display",
  "h1",
  "h2",
  "h3",
  "cardHero",
  "cardTitle",
  "cardCompact",
  "label",
  "labelSm",
]);

export interface AppTextProps extends TextProps {
  variant?: TypeRole;
  /** Token colour key (default text1) or any colour string. */
  color?: keyof ReturnType<typeof useTheme>["colors"] | (string & {});
  children?: React.ReactNode;
}

/**
 * The only text primitive screens should use: token type role + token colour, in-app text size on top
 * of OS Dynamic Type (capped 1.2x for headlines/labels, 1.4x for body per DESIGN section 4), Turkish-safe
 * uppercase for overlines, and `include font padding` off for tight Android line boxes.
 */
export function AppText({
  variant = "body",
  color = "text1",
  style,
  children,
  maxFontSizeMultiplier,
  ...rest
}: AppTextProps) {
  const { text, colors, isSenior, seniorScale, seniorFontCap } = useTheme();
  const { intl } = useI18n();
  const { textScale } = usePrefs();
  // Kolay mod replaces the 0.92-1.25 size preference with 1.25x / 1.5x / 1.75x and a cap that keeps
  // (in-app scale x OS font scale) under 2.2x, so 200 % Dynamic Type still fits.
  const scale = isSenior ? seniorScale : textScale;
  const base = text(variant);
  const { textTransform, ...flat } = base;
  // Capitals are reserved for the red breaking tag; every other small heading reads as plain sentence case
  // (easier to scan, kinder to Turkish dotted/dotless i, no tracked-out shouting).
  const shout = variant === "overline" && (color === "onBreaking" || color === "breaking");
  const quiet = variant === "overline" && !shout;
  const content =
    shout && textTransform === "uppercase" && typeof children === "string"
      ? children.toLocaleUpperCase(intl)
      : children;
  if (quiet) {
    flat.fontSize = 13;
    flat.lineHeight = 18;
    flat.letterSpacing = 0;
  }
  const c = (colors as Record<string, string>)[color] ?? color;
  return (
    <RNText
      allowFontScaling
      maxFontSizeMultiplier={
        maxFontSizeMultiplier ?? (isSenior ? seniorFontCap : HEADLINE_ROLES.has(variant) ? 1.2 : 1.4)
      }
      {...rest}
      style={[
        {
          ...flat,
          fontSize: flat.fontSize * scale,
          lineHeight: flat.lineHeight * scale,
          color: c,
          includeFontPadding: false,
        },
        style,
      ]}
    >
      {content}
    </RNText>
  );
}
