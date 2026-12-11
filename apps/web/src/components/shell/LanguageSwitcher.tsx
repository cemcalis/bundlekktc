"use client";

import { type ComponentType, useEffect, useState } from "react";
import { warmOverlays } from "@/components/ui/overlay-ctx";
import { LanguageButton } from "./LanguageButton";

type MenuProps = { className?: string; defaultOpen?: boolean };
const loadMenu = () => import("./LanguageMenu");

/**
 * Language menu: all 8 locales; incomplete ones are marked "Kısmen çevrildi" and fall back en -> tr.
 * Perf: renders a static button; the Radix dropdown (LanguageMenu) loads on idle / hover / first tap and
 * then takes over already open.
 */
export function LanguageSwitcher({ className }: { className?: string }) {
  const [Menu, setMenu] = useState<ComponentType<MenuProps> | null>(null);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    warmOverlays(loadMenu);
  }, []);
  useEffect(() => {
    if (!armed) return;
    let live = true;
    void loadMenu().then((m) => live && setMenu(() => m.LanguageMenu));
    return () => {
      live = false;
    };
  }, [armed]);
  if (Menu) return <Menu className={className} defaultOpen />;
  return (
    <LanguageButton
      className={className}
      onClick={() => setArmed(true)}
      onPointerEnter={() => warmOverlays(loadMenu, true)}
      onFocus={() => warmOverlays(loadMenu, true)}
    />
  );
}
