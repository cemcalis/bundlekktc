"use client";

import { Bookmark } from "lucide-react";
import { useTranslations } from "next-intl";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/lib/cn";

/** Save toggle (44 px hit area, separate from the card link). Behaviour is injected by the owner of the profile hooks. */
export function BookmarkButton({
  saved = false,
  onToggle,
  tone = "plain",
  className,
}: {
  saved?: boolean;
  onToggle?: (next: boolean) => void;
  tone?: "plain" | "overlay" | "raised";
  className?: string;
}) {
  const t = useTranslations("Ui.card");
  return (
    <IconButton
      label={saved ? t("unbookmark") : t("bookmark")}
      pressed={saved}
      tone={tone}
      onClick={() => onToggle?.(!saved)}
      className={cn("relative z-10", className)}
    >
      <Bookmark aria-hidden className="size-5" fill={saved ? "currentColor" : "none"} />
    </IconButton>
  );
}
