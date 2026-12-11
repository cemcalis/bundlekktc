"use client";

import { BellOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { useProfile } from "./ProfileProvider";

/** Mute toggle (hides this author's stories from your feeds). */
export function MuteButton({ kind, refId }: { kind: "source" | "topic" | "author"; refId: string }) {
  const p = useProfile();
  const t = useTranslations("Engage");
  const on = p.ready && p.isMuted(kind, refId);
  return (
    <Button
      variant={on ? "primary" : "ghost"}
      size="sm"
      aria-pressed={on}
      icon={<BellOff aria-hidden className="size-4" />}
      onClick={() => void p.toggleMute(kind, refId)}
    >
      {on ? t("unmute") : t("mute")}
    </Button>
  );
}
