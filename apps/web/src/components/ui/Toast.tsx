"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";

interface ToastItem {
  id: number;
  leaving?: boolean;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastApi {
  /** Single inverted toast, auto-hides after 4 s (DESIGN §9). */
  show: (
    message: string,
    opts?: { actionLabel?: string; onAction?: () => void; durationMs?: number },
  ) => void;
  dismiss: () => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) return { show: () => undefined, dismiss: () => undefined };
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("Ui.toast");
  const [item, setItem] = useState<ToastItem | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const seq = useRef(0);

  // exit = a short CSS fade (`data-leaving`), then unmount; no animation library in the shared bundle
  const leave = useCallback(() => {
    clearTimeout(timer.current);
    setItem((cur) => (cur ? { ...cur, leaving: true } : cur));
    timer.current = setTimeout(() => setItem(null), 140);
  }, []);
  const dismiss = leave;
  const show = useCallback<ToastApi["show"]>(
    (message, opts) => {
      clearTimeout(timer.current);
      seq.current += 1;
      setItem({ id: seq.current, message, actionLabel: opts?.actionLabel, onAction: opts?.onAction });
      timer.current = setTimeout(leave, opts?.durationMs ?? 4000);
    },
    [leave],
  );
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[var(--ada-z-toast)] flex justify-center px-4 pb-[max(16px,env(safe-area-inset-bottom))] max-md:mb-[var(--ada-tabbar-h,0px)]"
      >
        {item ? (
          <div
            key={item.id}
            data-leaving={item.leaving ? "" : undefined}
            className="ada-toast pointer-events-auto flex max-w-[min(92vw,420px)] items-center gap-3 rounded-pill bg-text-1 py-2 ps-5 pe-2 text-sm text-bg shadow-e3"
          >
            <span className="py-1 font-medium">{item.message}</span>
            {item.actionLabel ? (
              <button
                type="button"
                onClick={() => {
                  item.onAction?.();
                  dismiss();
                }}
                className="min-h-11 rounded-pill px-3 font-bold text-brand underline-offset-4 hover:underline"
              >
                {item.actionLabel}
              </button>
            ) : null}
            <button
              type="button"
              onClick={dismiss}
              aria-label={t("dismiss")}
              className="inline-flex size-9 items-center justify-center rounded-pill opacity-70 hover:opacity-100"
            >
              <X aria-hidden className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}
