"use client";

import type { Region } from "@ada/shared";
import { ChevronDown, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentPropsWithRef } from "react";

/** The compact (phone) region button, no Radix: static markup and Radix trigger. */
export function RegionButton({ region, ...rest }: { region: Region } & ComponentPropsWithRef<"button">) {
  const t = useTranslations("Shell.region");
  return (
    <button
      type="button"
      aria-label={`${t("label")}: ${t(region)}`}
      {...rest}
      className="ada-press inline-flex h-11 min-w-0 max-w-full shrink items-center gap-1.5 whitespace-nowrap ada-glass ada-glass-thin ada-glass-flat rounded-pill ps-2.5 pe-2 text-[0.875rem] font-semibold text-text-1"
    >
      <MapPin aria-hidden className="size-3.5 text-brand" />
      <span className="min-w-0 truncate">{t(region)}</span>
      <ChevronDown aria-hidden className="size-3.5 text-text-2" />
    </button>
  );
}
