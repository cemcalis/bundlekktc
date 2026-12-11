"use client";

import { LOCALES } from "@ada/shared";
import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ComponentPropsWithRef } from "react";
import { cn } from "@/lib/cn";

/** The header language button (no Radix): used by the static switcher and as the Radix trigger. */
export function LanguageButton({
  className,
  pending,
  ...rest
}: { pending?: boolean } & ComponentPropsWithRef<"button">) {
  const t = useTranslations("Shell.language");
  const current = useLocale();
  const cur = LOCALES.find((l) => l.code === current);
  return (
    <button
      type="button"
      aria-label={t("current", { language: cur?.nativeName ?? current })}
      aria-busy={pending || undefined}
      {...rest}
      className={cn(
        "ada-press inline-flex h-11 shrink-0 items-center gap-1.5 rounded-pill px-3 text-sm font-semibold text-text-1 transition-colors hover:bg-bg-sunken data-[state=open]:bg-bg-sunken",
        className,
      )}
    >
      <Languages aria-hidden className="size-[18px]" />
      <span className="ada-t-label-sm uppercase">{current}</span>
    </button>
  );
}
