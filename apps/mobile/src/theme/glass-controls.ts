import { useGlassMode } from "./glass";
import { CONTROL_ALPHA, withAlpha } from "./glass-math";
import { useTheme } from "./theme-provider";

/**
 * Fill for tiles, keys and chips that sit directly on an `Aura` backdrop (no glass panel behind them):
 * `surfaceRaised` at `CONTROL_ALPHA` so the wash reads through; opaque under reduce transparency / high contrast.
 */
export function useControlFill(): string {
  const { colors, scheme } = useTheme();
  const mode = useGlassMode();
  return mode === "solid" ? colors.surfaceRaised : withAlpha(colors.surfaceRaised, CONTROL_ALPHA[scheme]);
}
