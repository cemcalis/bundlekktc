"use client";

import type { Headline as HeadlineData } from "@ada/shared";
import { Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { hasAlternateHeadline, setShowOriginal, useShowOriginal } from "@/components/story/Headline";
import { cn } from "@/lib/cn";

/**
 * Visible "AI başlığı düzenledi" mark (Bundle parity: the reader always sees that a headline was rewritten and can
 * flip to the publisher's original with one tap). The choice is the shared, persisted headline preference, so
 * flipping on one card flips every headline. Renders nothing for headlines AI did not touch.
 */
export function HeadlineMark({
  headline,
  onImage = false,
  className,
}: {
  headline: HeadlineData;
  onImage?: boolean;
  className?: string;
}) {
  const t = useTranslations("Parity.mark");
  const original = useShowOriginal();
  if (!hasAlternateHeadline(headline)) return null;
  return (
    <button
      type="button"
      onClick={() => setShowOriginal(!original)}
      aria-pressed={original}
      title={original ? t("showNeutral") : t("aiEditedHint")}
      data-testid="headline-mark"
      className={cn(
        "ada-t-label-sm ada-hit relative z-10 inline-flex min-h-6 items-center gap-1 rounded-pill px-2 py-0.5 transition-colors",
        onImage
          ? "bg-white/15 text-white hover:bg-white/25"
          : original
            ? "bg-bg-sunken text-text-1 hover:bg-border"
            : "bg-accent-soft text-accent-text hover:opacity-90",
        "after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']",
        className,
      )}
    >
      <Sparkles aria-hidden className="size-3" />
      {original ? t("showingOriginal") : t("aiEdited")}
    </button>
  );
}
