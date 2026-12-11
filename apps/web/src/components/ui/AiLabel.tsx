"use client";

import { Info, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { Popover, PopoverContent, PopoverTrigger } from "./Overlay";

/**
 * "AI özeti" label with a one-tap explainer popover (BRIEF §5: AI text is always labeled).
 * `label` defaults to the localized summary label; pass the API's `AiText.label` when available.
 */
export function AiLabel({
  label,
  kind = "summary",
  compact = false,
  className,
}: {
  label?: string;
  kind?: "summary" | "headline" | "translation" | "answer";
  compact?: boolean;
  className?: string;
}) {
  const t = useTranslations("ai");
  const u = useTranslations("Ui.ai");
  const text = label ?? t(`${kind}Label` as "summaryLabel");
  return (
    <span
      className={cn(
        "ada-t-label-sm inline-flex items-center gap-1 rounded-pill bg-accent-soft py-0.5 ps-2 pe-0.5 text-accent-text",
        className,
      )}
    >
      <Sparkles aria-hidden className="size-3.5" />
      <span className={cn(compact && "sr-only sm:not-sr-only")}>{text}</span>
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={u("explainerOpen")}
            className="relative inline-flex size-5 items-center justify-center rounded-pill hover:bg-accent/20 after:absolute after:-inset-3 after:content-['']"
          >
            <Info aria-hidden className="size-3.5" />
          </button>
        </PopoverTrigger>
        <PopoverContent>
          <p className="ada-t-label mb-1">{u("explainerTitle")}</p>
          <p className="ada-t-body-sm text-text-2">{t("explainer")}</p>
        </PopoverContent>
      </Popover>
    </span>
  );
}
