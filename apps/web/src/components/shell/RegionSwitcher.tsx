"use client";

import { REGIONS, type Region } from "@ada/shared";
import { useTranslations } from "next-intl";
import { type ComponentType, useEffect, useState } from "react";
import { warmOverlays } from "@/components/ui/overlay-ctx";
import { Segmented } from "@/components/ui/Segmented";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { RegionButton } from "./RegionButton";
import { parseRegion, useRegionState } from "./region-state";

export { parseRegion };

const loadMenu = () => import("./RegionMenu");

/** Kıbrıs / Türkiye / Dünya: segmented from 768 px, menu button below (Radix menu loads on idle / hover / first tap). */
export function RegionSwitcher({ className }: { className?: string }) {
  const t = useTranslations("Shell.region");
  const { region, set } = useRegionState();
  const options = REGIONS.map((r) => ({ value: r, label: t(r) }));
  const [Menu, setMenu] = useState<ComponentType<{ defaultOpen?: boolean }> | null>(null);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    warmOverlays(loadMenu);
  }, []);
  useEffect(() => {
    if (!armed) return;
    let live = true;
    void loadMenu().then((m) => live && setMenu(() => m.RegionMenu));
    return () => {
      live = false;
    };
  }, [armed]);
  return (
    <div className={cn("flex items-center", className)}>
      <div className="hidden md:block">
        <Segmented<Region> label={t("label")} size="sm" value={region} onChange={set} options={options} />
      </div>
      {/* Global English edition: world sources with the English interface */}
      <Link
        href="/?region=world"
        locale="en"
        hrefLang="en"
        className="ada-t-label-sm ms-2 hidden min-h-11 whitespace-nowrap items-center ada-glass ada-glass-thin ada-glass-flat rounded-pill px-2.5 text-text-2 hover:text-text-1 2xl:inline-flex"
      >
        {t("global")}
      </Link>
      <div className="md:hidden">
        {Menu ? (
          <Menu defaultOpen />
        ) : (
          <RegionButton
            region={region}
            onClick={() => setArmed(true)}
            onPointerEnter={() => warmOverlays(loadMenu, true)}
            onFocus={() => warmOverlays(loadMenu, true)}
          />
        )}
      </div>
    </div>
  );
}
