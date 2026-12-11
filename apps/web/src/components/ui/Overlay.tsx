"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import {
  DialogCtx,
  OverlayClose,
  type OverlayRootProps,
  OverlayTrigger,
  PopoverCtx,
  useOverlay,
  useOverlayState,
} from "./overlay-ctx";
import type { DialogContentProps } from "./overlay-impl";

/**
 * Dialog / Sheet / Popover with the same API as the Radix primitives they wrap, but the Radix code (focus trap,
 * scroll lock, floating-ui, ~35 kB gzip) is code-split: `Dialog`/`Popover`/triggers are light client components and
 * `overlay-impl.tsx` loads on first open (prefetched on idle and on trigger hover/focus). See overlay-ctx.tsx.
 */
const loadImpl = () => import("./overlay-impl");
const DialogContentImpl = dynamic(() => loadImpl().then((m) => m.DialogContentImpl), {
  ssr: false,
  loading: () => null,
});
const PopoverContentImpl = dynamic(() => loadImpl().then((m) => m.PopoverContentImpl), {
  ssr: false,
  loading: () => null,
});

/* ------------------------------------------------------------------ Dialog / Sheet */

export function Dialog(props: OverlayRootProps) {
  const state = useOverlayState("dialog", props);
  return <DialogCtx.Provider value={state}>{props.children}</DialogCtx.Provider>;
}

export function DialogTrigger(props: Omit<ComponentProps<typeof OverlayTrigger>, "state" | "load">) {
  return <OverlayTrigger state={useOverlay(DialogCtx)} load={loadImpl} {...props} />;
}

export function DialogClose(props: Omit<ComponentProps<typeof OverlayClose>, "state">) {
  return <OverlayClose state={useOverlay(DialogCtx)} {...props} />;
}

/**
 * One content component for Dialog (centered) and Sheet (bottom / end drawer).
 * Radix gives focus trap, Esc, scroll lock, aria-modal. Animations: tokens (collapse on reduced motion).
 */
export function DialogContent(props: DialogContentProps) {
  const { everOpen } = useOverlay(DialogCtx);
  return everOpen ? <DialogContentImpl {...props} /> : null;
}

/** Alias for readability at call sites. */
export const Sheet = Dialog;
export const SheetTrigger = DialogTrigger;
export const SheetContent = DialogContent;

/* ------------------------------------------------------------------ Popover */

export function Popover(props: OverlayRootProps) {
  const state = useOverlayState("dialog", props);
  return <PopoverCtx.Provider value={state}>{props.children}</PopoverCtx.Provider>;
}

export function PopoverTrigger(props: Omit<ComponentProps<typeof OverlayTrigger>, "state" | "load">) {
  return <OverlayTrigger state={useOverlay(PopoverCtx)} load={loadImpl} {...props} />;
}

export function PopoverContent(props: ComponentProps<typeof PopoverContentImpl>) {
  const { everOpen } = useOverlay(PopoverCtx);
  return everOpen ? <PopoverContentImpl {...props} /> : null;
}
