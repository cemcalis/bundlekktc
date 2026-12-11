import { breakpoints } from "@ada/tokens";
import { useWindowDimensions } from "react-native";
import { useTheme } from "./theme-provider";

export type LayoutClass = "phone" | "tablet";

/** Adaptive layout: two-column feed from 768 pt (BRIEF section 17). Kolay mod is always one column. */
export function useLayoutClass(): {
  layoutClass: LayoutClass;
  width: number;
  height: number;
  isTablet: boolean;
} {
  const { width, height } = useWindowDimensions();
  const { isSenior } = useTheme();
  const isTablet = width >= breakpoints.md && !isSenior;
  return { layoutClass: isTablet ? "tablet" : "phone", width, height, isTablet };
}

export function useBreakpoint(): "xs" | "sm" | "md" | "lg" | "xl" | "xxl" {
  const { width } = useWindowDimensions();
  if (width >= breakpoints.xxl) return "xxl";
  if (width >= breakpoints.xl) return "xl";
  if (width >= breakpoints.lg) return "lg";
  if (width >= breakpoints.md) return "md";
  if (width >= breakpoints.sm) return "sm";
  return "xs";
}
