"use client";

import { useTranslations } from "next-intl";
import { BookmarkButton } from "@/components/story/BookmarkButton";
import { useToast } from "@/components/ui/Toast";
import { useProfile } from "./ProfileProvider";

/** Save toggle wired to the lazy device profile (created on the first save). */
export function SaveButton({
  subject,
  shortId,
  tone,
  surface,
}: {
  subject: "story" | "article";
  shortId: string;
  tone?: "plain" | "overlay" | "raised";
  surface?: string;
}) {
  const p = useProfile();
  const t = useTranslations("action");
  const toast = useToast();
  return (
    <BookmarkButton
      tone={tone}
      saved={p.ready && p.isSaved(subject, shortId)}
      onToggle={async () => {
        const now = await p.toggleSave(subject, shortId, surface);
        toast.show(now ? t("saved") : t("save"));
      }}
    />
  );
}
