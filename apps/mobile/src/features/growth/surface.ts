import type { GrowthSurface } from "@ada/shared";

/** Where in the app we are, for the prompt rules (never in onboarding, settings, full-screen readers...). */
export function surfaceOf(path: string): GrowthSurface {
  const p = path.split("?")[0] ?? "/";
  if (p === "/" || p === "/index") return "home";
  if (p.startsWith("/story/") || p.startsWith("/article/")) return "story";
  if (p.startsWith("/onboarding")) return "onboarding";
  if (
    p.startsWith("/ben") ||
    p.startsWith("/account") ||
    p.startsWith("/widget-guide") ||
    p.startsWith("/haber-merkezi")
  )
    return "settings";
  if (
    p.startsWith("/kisa") ||
    p.startsWith("/reader/") ||
    p.startsWith("/games") ||
    p.startsWith("/ask") ||
    p.startsWith("/digest") ||
    p.startsWith("/gunun-ozeti")
  )
    return "immersive";
  if (p.startsWith("/ara")) return "search";
  if (p.startsWith("/kesfet")) return "feed";
  if (p.startsWith("/saved")) return "saved";
  if (p.startsWith("/topic/")) return "topic";
  return "other";
}
