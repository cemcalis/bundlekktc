"use client";

import type { Follow } from "@ada/shared";
import { Check, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { useProfile } from "./ProfileProvider";

/** Follow toggle for source / topic / district / category hubs. */
export function FollowButton({
  kind,
  refId,
  className,
}: {
  kind: Follow["kind"];
  refId: string;
  className?: string;
}) {
  const p = useProfile();
  const t = useTranslations("Rest.me");
  const on = p.ready && p.isFollowing(kind, refId);
  return (
    <Button
      variant={on ? "secondary" : "primary"}
      size="sm"
      aria-pressed={on}
      className={className}
      icon={on ? <Check aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />}
      onClick={() => void p.toggleFollow(kind, refId)}
    >
      {on ? t("following") : t("follow")}
    </Button>
  );
}
