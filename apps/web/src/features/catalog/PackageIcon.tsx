import type { CatalogPackage } from "@ada/shared";
import {
  Building2,
  Cpu,
  Globe,
  GraduationCap,
  HeartPulse,
  Landmark,
  Languages,
  type LucideIcon,
  MapPin,
  Newspaper,
  Sparkles,
  TreePalm,
  TrendingUp,
  Trophy,
  Vote,
} from "lucide-react";
import { cn } from "@/lib/cn";

const ICONS: Record<CatalogPackage["icon"], LucideIcon> = {
  newspaper: Newspaper,
  "trending-up": TrendingUp,
  trophy: Trophy,
  cpu: Cpu,
  "heart-pulse": HeartPulse,
  "graduation-cap": GraduationCap,
  "palm-tree": TreePalm,
  sparkles: Sparkles,
  globe: Globe,
  vote: Vote,
  landmark: Landmark,
  "map-pin": MapPin,
  languages: Languages,
  building: Building2,
};

/** Package / interest glyph on a brand-soft tile (our own simple icon set, never a publisher mark). */
export function PackageIcon({ icon, className }: { icon: CatalogPackage["icon"]; className?: string }) {
  const I = ICONS[icon];
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand-soft-text",
        className,
      )}
    >
      <I className="size-5" />
    </span>
  );
}
