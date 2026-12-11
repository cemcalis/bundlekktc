"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent } from "@/components/ui/Overlay";
import { InstallGuide } from "./PromptView";

/** Bottom sheet with the install guide (iOS: Share -> Add to Home Screen; others: the browser's install icon). */
export function GuideSheet({
  open,
  onOpenChange,
  ios,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  ios: boolean;
}) {
  const t = useTranslations("Growth.install");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        side="bottom"
        title={t("iosTitle")}
        footer={
          <Button block onClick={() => onOpenChange(false)}>
            {t("done")}
          </Button>
        }
      >
        <InstallGuide ios={ios} />
      </DialogContent>
    </Dialog>
  );
}
