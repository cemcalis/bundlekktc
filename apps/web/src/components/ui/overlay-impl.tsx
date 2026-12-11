"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { IconButton } from "./Button";
import { DialogCtx, PopoverCtx, useOverlay } from "./overlay-ctx";

/** Radix-backed implementation, code-split from `Overlay.tsx` (loaded on first open / idle / trigger intent). */

type Side = "bottom" | "end" | "responsive";

export interface DialogContentProps {
  title: string;
  description?: string;
  /** hide the visible title (kept for screen readers) */
  hideTitle?: boolean;
  children: ReactNode;
  className?: string;
  /** Sheet: slides from the bottom, from the end edge, or bottom on phones + end drawer from 768px. */
  side?: Side;
  /** Centered modal instead of a sheet. */
  modal?: boolean;
  footer?: ReactNode;
}

export function DialogContentImpl({
  title,
  description,
  hideTitle,
  children,
  className,
  side = "responsive",
  modal = false,
  footer,
}: DialogContentProps) {
  const t = useTranslations("Ui");
  const { open, setOpen, triggerRef } = useOverlay(DialogCtx);
  const panel = modal
    ? "ada-pop inset-0 m-auto h-fit max-h-[88dvh] w-[min(92vw,480px)] rounded-xl"
    : side === "bottom"
      ? "ada-sheet-bottom inset-x-0 bottom-0 max-h-[88dvh] rounded-t-xl"
      : side === "end"
        ? "ada-sheet-side inset-y-0 end-0 w-[min(100vw,420px)]"
        : "ada-sheet-bottom md:ada-sheet-side-md inset-x-0 bottom-0 max-h-[88dvh] rounded-t-xl md:inset-x-auto md:inset-y-0 md:end-0 md:max-h-none md:w-[420px] md:rounded-none";
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="ada-overlay ada-glass-scrim fixed inset-0 z-[var(--ada-z-sheet)]" />
        <DialogPrimitive.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          onCloseAutoFocus={(e) => {
            const el = triggerRef.current;
            if (el?.isConnected) {
              e.preventDefault();
              el.focus();
            }
          }}
          className={cn(
            "ada-glass-panel fixed z-[var(--ada-z-modal)] flex flex-col overflow-hidden text-text-1 outline-none",
            panel,
            className,
          )}
        >
          {!modal && side !== "end" ? (
            <div aria-hidden className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-pill bg-text-3/40 md:hidden" />
          ) : null}
          <div className="flex items-start gap-3 px-5 pt-4 pb-2">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className={cn("ada-t-h3", hideTitle && "sr-only")}>
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="ada-t-body-sm mt-1 text-text-2">
                  {description}
                </DialogPrimitive.Description>
              ) : null}
            </div>
            <DialogPrimitive.Close asChild>
              <IconButton label={t("close")} className="-me-2 -mt-1">
                <X aria-hidden className="size-5" />
              </IconButton>
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
          {footer ? (
            <div className="border-t border-[var(--ada-glass-edge)] bg-[color-mix(in_srgb,var(--ada-surface)_55%,transparent)] px-5 py-3">
              {footer}
            </div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function PopoverContentImpl({
  className,
  children,
  sideOffset = 8,
  ...rest
}: ComponentProps<typeof PopoverPrimitive.Content>) {
  const { open, setOpen, triggerRef } = useOverlay(PopoverCtx);
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Anchor virtualRef={triggerRef} />
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          sideOffset={sideOffset}
          collisionPadding={12}
          onCloseAutoFocus={(e) => {
            const el = triggerRef.current;
            if (el?.isConnected) {
              e.preventDefault();
              el.focus();
            }
          }}
          className={cn(
            "ada-pop ada-glass-panel z-[var(--ada-z-dropdown)] w-[min(92vw,320px)] rounded-lg p-4 text-text-1 outline-none",
            className,
          )}
          {...rest}
        >
          {children}
          <PopoverPrimitive.Arrow className="fill-[var(--ada-glass-solid-thick)]" />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
