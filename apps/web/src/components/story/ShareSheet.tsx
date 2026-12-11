// biome-ignore-all lint/a11y/useSemanticElements: ARIA widget roles (radiogroup/tablist/dialog) are required by the design; native elements cannot express them
"use client";

import { Camera, Check, Download, Link2, MessageCircle, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/Overlay";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/cn";

export interface ShareTarget {
  id: "whatsapp" | "instagram" | "facebook" | "copy" | "save" | (string & {});
  label: string;
  icon: ReactNode;
  /** Plain link target (WhatsApp / Facebook share URLs). */
  href?: string;
  /** Injected behaviour (copy to clipboard, generate + download card, native share...). */
  onSelect?: () => void | Promise<void>;
}

/** Neutral Lucide glyphs (Lucide v1 has no brand logos, DESIGN §7). */
export const SHARE_ICONS = {
  whatsapp: <MessageCircle aria-hidden className="size-6" />,
  instagram: <Camera aria-hidden className="size-6" />,
  facebook: <Users aria-hidden className="size-6" />,
  copy: <Link2 aria-hidden className="size-6" />,
  save: <Download aria-hidden className="size-6" />,
};

function Tile({ target, onDone }: { target: ShareTarget; onDone: () => void }) {
  const [done, setDone] = useState(false);
  const cls =
    "ada-press flex min-h-[88px] flex-col items-center justify-center gap-2 rounded-md ada-card p-3 text-center text-text-1 transition-colors hover:bg-bg-sunken";
  const inner = (
    <>
      <span className="inline-flex size-11 items-center justify-center rounded-pill bg-brand-soft text-brand-soft-text">
        {done ? <Check aria-hidden className="size-6" /> : target.icon}
      </span>
      <span className="ada-t-label-sm">{target.label}</span>
    </>
  );
  if (target.href) {
    return (
      <a href={target.href} target="_blank" rel="noopener" className={cls} onClick={onDone}>
        {inner}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={cls}
      onClick={async () => {
        await target.onSelect?.();
        setDone(true);
        onDone();
      }}
    >
      {inner}
    </button>
  );
}

/**
 * Share sheet SHELL (DESIGN §9): preview of the generated card + target tiles + utility actions.
 * The actual actions are injected through `targets` (page/social modules own link building, card
 * generation and clipboard). `onShared` fires after any completed action ("Paylaşıldı" toast hook).
 */
export function ShareSheet({
  trigger,
  title,
  preview,
  targets,
  utilities = [],
  open,
  onOpenChange,
  onShared,
}: {
  trigger?: ReactNode;
  title?: string;
  /** Preview slot: usually an <img> of /og card or a ShareCardPreview. */
  preview?: ReactNode;
  targets: ShareTarget[];
  /** Copy link / Save card. */
  utilities?: ShareTarget[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onShared?: (target: ShareTarget) => void;
}) {
  const t = useTranslations("Ui.share");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent title={title ?? t("title")} side="responsive">
        <div className="flex flex-col gap-5 pt-2">
          <div
            aria-label={t("preview")}
            role="group"
            className="mx-auto flex aspect-[9/14] max-h-[320px] w-auto items-center justify-center overflow-hidden rounded-lg border border-border bg-bg-sunken"
          >
            {preview}
          </div>
          <div className={cn("grid gap-3", targets.length > 2 ? "grid-cols-3" : "grid-cols-2")}>
            {targets.map((tg) => (
              <Tile key={tg.id} target={tg} onDone={() => onShared?.(tg)} />
            ))}
          </div>
          {utilities.length > 0 ? (
            <div className="flex flex-col gap-2">
              {utilities.map((u) => (
                <Button
                  key={u.id}
                  variant="secondary"
                  block
                  icon={<span className="[&>svg]:size-5">{u.icon}</span>}
                  onClick={async () => {
                    await u.onSelect?.();
                    onShared?.(u);
                  }}
                >
                  {u.label}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Convenience: toast the localized "link copied" message. */
export function useCopiedToast() {
  const toast = useToast();
  const t = useTranslations("Ui.share");
  return () => toast.show(t("copied"));
}
