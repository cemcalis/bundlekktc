"use client";

import { LayoutGrid, Rows3 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { type Density, readDensity, writeDensity } from "./density";

/** "Kartlar | Liste": two big labelled buttons, remembered in a cookie. */
export function DensityToggle() {
  const t = useTranslations("Engage.density");
  const [d, setD] = useState<Density>("card");
  useEffect(() => setD(readDensity()), []);
  const pick = (next: Density) => {
    setD(next);
    writeDensity(next);
  };
  const items: { value: Density; label: string; icon: React.ReactNode }[] = [
    { value: "card", label: t("card"), icon: <LayoutGrid aria-hidden className="size-4" /> },
    { value: "list", label: t("list"), icon: <Rows3 aria-hidden className="size-4" /> },
  ];
  return (
    <fieldset className="min-w-0 ada-glass ada-glass-thin ada-glass-flat inline-flex rounded-pill border border-border p-0.5">
      <legend className="sr-only">{t("label")}</legend>
      {items.map((i) => (
        <button
          key={i.value}
          type="button"
          aria-pressed={d === i.value}
          onClick={() => pick(i.value)}
          className={`ada-press inline-flex min-h-11 whitespace-nowrap items-center gap-1.5 rounded-pill px-3.5 text-[0.875rem] font-semibold transition-colors ${
            d === i.value ? "bg-brand-soft text-brand-soft-text" : "text-text-2 hover:text-text-1"
          }`}
        >
          {i.icon}
          {i.label}
        </button>
      ))}
    </fieldset>
  );
}
