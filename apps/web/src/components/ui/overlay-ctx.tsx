"use client";

import {
  Children,
  type Context,
  cloneElement,
  createContext,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * Light open-state shell for Dialog / Popover (perf: the Radix implementation, focus trap, scroll lock and
 * floating-ui are ~35 kB gzip, and cards on every page render a trigger). The trigger lives here (plain React,
 * identical markup/ARIA); the Radix part (`overlay-impl.tsx`) is loaded the first time the overlay opens, or
 * on idle / first hover or focus of a trigger, so opening is instant in practice.
 */
export interface OverlayState {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** The element that opened the overlay (focus returns here on close, Safari does not focus buttons on click). */
  triggerRef: RefObject<HTMLElement | null>;
  /** Mount the implementation once the overlay has been opened (keeps the exit animation alive). */
  everOpen: boolean;
  popup: "dialog" | "true";
}

function makeCtx(name: string) {
  const Ctx = createContext<OverlayState | null>(null);
  Ctx.displayName = name;
  return Ctx;
}

export function useOverlay(Ctx: Context<OverlayState | null>): OverlayState {
  const v = useContext(Ctx);
  if (!v) throw new Error(`${Ctx.displayName}: used outside its root`);
  return v;
}

export function useOverlayState(
  popup: OverlayState["popup"],
  { open: controlled, defaultOpen = false, onOpenChange }: OverlayRootProps,
): OverlayState {
  const [inner, setInner] = useState(defaultOpen);
  const open = controlled ?? inner;
  const [everOpen, setEverOpen] = useState(open);
  if (open && !everOpen) setEverOpen(true);
  const triggerRef = useRef<HTMLElement | null>(null);
  const onChange = useRef(onOpenChange);
  onChange.current = onOpenChange;
  const isControlled = controlled !== undefined;
  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) setInner(next);
      onChange.current?.(next);
    },
    [isControlled],
  );
  return useMemo(() => ({ open, setOpen, triggerRef, everOpen, popup }), [open, setOpen, everOpen, popup]);
}

export interface OverlayRootProps {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: ReactNode;
}

let warmed = false;
/** Fetch the Radix chunk once: after load + idle (skipped on Save-Data / 2g), or on first intent. */
export function warmOverlays(load: () => Promise<unknown>, immediate = false) {
  if (warmed || typeof window === "undefined") return;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
    .connection;
  const frugal = conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? "");
  const go = () => {
    if (warmed) return;
    warmed = true;
    void load().catch(() => {
      warmed = false;
    });
  };
  if (immediate) return go();
  if (frugal) return;
  const idle = () => {
    const ric = (
      window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }
    ).requestIdleCallback;
    if (ric) ric(go, { timeout: 8000 });
    else setTimeout(go, 4000);
  };
  const after = () => setTimeout(idle, 3000);
  if (document.readyState === "complete") after();
  else window.addEventListener("load", after, { once: true });
}

interface TriggerBase {
  asChild?: boolean;
  children?: ReactNode;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
}

/** Trigger with Radix-compatible ARIA; `asChild` clones the single child (like Radix Slot). */
export function OverlayTrigger({
  state,
  load,
  asChild,
  children,
  onClick,
  ...rest
}: TriggerBase & {
  state: OverlayState;
  load: () => Promise<unknown>;
} & Omit<React.ComponentPropsWithoutRef<"button">, "onClick" | "children">) {
  useEffect(() => {
    warmOverlays(load);
  }, [load]);
  const intent = () => warmOverlays(load, true);
  const attrs = {
    "aria-haspopup": state.popup,
    "aria-expanded": state.open,
    "data-state": state.open ? "open" : "closed",
    onPointerEnter: intent,
    onFocus: intent,
  } as const;
  const click = (e: MouseEvent<HTMLElement>, childClick?: (e: MouseEvent<HTMLElement>) => void) => {
    childClick?.(e);
    onClick?.(e);
    if (e.defaultPrevented) return;
    state.triggerRef.current = e.currentTarget;
    state.setOpen(!state.open);
  };
  if (asChild) {
    const child = Children.only(children) as ReactElement<{
      onClick?: (e: MouseEvent<HTMLElement>) => void;
      onPointerEnter?: (e: unknown) => void;
      onFocus?: (e: unknown) => void;
    }>;
    return cloneElement(child, {
      ...attrs,
      onPointerEnter: (e: unknown) => {
        child.props.onPointerEnter?.(e);
        intent();
      },
      onFocus: (e: unknown) => {
        child.props.onFocus?.(e);
        intent();
      },
      onClick: (e: MouseEvent<HTMLElement>) => click(e, child.props.onClick),
    });
  }
  return (
    <button type="button" {...rest} {...attrs} onClick={(e) => click(e)}>
      {children}
    </button>
  );
}

/** Close control for use inside content (`asChild` clones the single child). */
export function OverlayClose({
  state,
  asChild,
  children,
  onClick,
  ...rest
}: TriggerBase & { state: OverlayState } & Omit<
    React.ComponentPropsWithoutRef<"button">,
    "onClick" | "children"
  >) {
  const click = (e: MouseEvent<HTMLElement>, childClick?: (e: MouseEvent<HTMLElement>) => void) => {
    childClick?.(e);
    onClick?.(e);
    if (!e.defaultPrevented) state.setOpen(false);
  };
  if (asChild) {
    const child = Children.only(children) as ReactElement<{ onClick?: (e: MouseEvent<HTMLElement>) => void }>;
    return cloneElement(child, { onClick: (e: MouseEvent<HTMLElement>) => click(e, child.props.onClick) });
  }
  return (
    <button type="button" {...rest} onClick={(e) => click(e)}>
      {children}
    </button>
  );
}

export const DialogCtx = makeCtx("Dialog");
export const PopoverCtx = makeCtx("Popover");
