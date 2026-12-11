"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Inbox, Loader2, RefreshCw, TriangleAlert, X } from "lucide-react";
import {
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useId,
  useState,
} from "react";
import { cn } from "@/lib/cn";
import type { AdminApiError } from "./client";
import { useL } from "./runtime";

/* ---------------------------------------------------------------- layout */

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="ada-t-h2 text-text-1">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-2xl text-[0.875rem] text-text-2">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Card({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn("rounded-lg border border-border bg-surface shadow-[var(--ada-shadow-e1)]", className)}
    >
      {title || actions ? (
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-border px-4 py-2">
          <h2 className="ada-t-label text-text-1">{title}</h2>
          {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export type Tone = "ok" | "warn" | "bad" | "info" | "mute" | "brand";
const TONE: Record<Tone, string> = {
  ok: "bg-success-soft text-success",
  warn: "bg-warning-soft text-warning",
  bad: "bg-breaking-soft text-breaking",
  info: "bg-info-soft text-info",
  mute: "bg-bg-sunken text-text-2",
  brand: "bg-brand-soft text-brand-soft-text",
};

export function Badge({
  tone = "mute",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-pill px-2 py-0.5 text-[0.8125rem] font-semibold leading-[1.4]",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: Tone;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-surface p-4 shadow-[var(--ada-shadow-e1)]">
      <div className="ada-t-overline truncate text-text-3">{label}</div>
      <div
        className={cn(
          "ada-t-number-lg mt-1 tabular-nums",
          tone === "bad"
            ? "text-breaking"
            : tone === "warn"
              ? "text-warning"
              : tone === "ok"
                ? "text-success"
                : "text-text-1",
        )}
      >
        {value}
      </div>
      {sub ? <div className="mt-0.5 text-[0.8125rem] text-text-2">{sub}</div> : null}
    </div>
  );
}

export function Meter({ pct, tone }: { pct: number; tone?: Tone }) {
  const p = Math.max(0, Math.min(100, pct));
  const t = tone ?? (p >= 90 ? "bad" : p >= 70 ? "warn" : "ok");
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(p)}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 w-full overflow-hidden rounded-pill bg-bg-sunken"
    >
      <div
        className={cn(
          "h-full rounded-pill",
          t === "bad" ? "bg-breaking" : t === "warn" ? "bg-warning" : "bg-success",
        )}
        style={{ width: `${p}%` }}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- controls */

type BtnVariant = "primary" | "secondary" | "ghost" | "danger";
const BTN: Record<BtnVariant, string> = {
  primary: "bg-brand text-brand-contrast hover:bg-brand-hover border-transparent",
  secondary: "bg-surface text-text-1 border-border-strong hover:bg-bg-sunken",
  ghost: "bg-transparent text-text-2 border-transparent hover:bg-bg-sunken hover:text-text-1",
  danger: "bg-breaking text-on-breaking border-transparent hover:opacity-90",
};

export function Btn({
  variant = "secondary",
  loading,
  icon,
  className,
  children,
  type = "button",
  size = "md",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  loading?: boolean;
  icon?: ReactNode;
  size?: "sm" | "md";
}) {
  return (
    <button
      type={type}
      {...rest}
      disabled={rest.disabled || loading}
      className={cn(
        "inline-flex select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md border font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:pointer-events-none disabled:opacity-45",
        size === "sm" ? "min-h-8 px-2.5 text-[0.8125rem]" : "min-h-10 px-3.5 text-[0.875rem]",
        BTN[variant],
        className,
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

export const inputCls =
  "min-h-10 rounded-md border border-border-strong bg-surface px-3 text-[0.9375rem] text-text-1 placeholder:text-text-3 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand disabled:opacity-50";

/** Full width by default; pass `w-auto` (or any `w-*`) to size it. */
const widthOf = (c?: string) => (c && /(^|\s)w-/.test(c) ? "" : "w-full");

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(inputCls, widthOf(props.className), props.className)} />;
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      {...props}
      className={cn(inputCls, widthOf(props.className), "min-h-24 py-2 leading-relaxed", props.className)}
    />
  );
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(inputCls, widthOf(props.className), "pe-8", props.className)} />;
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: (id: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label htmlFor={id} className="ada-t-label-sm text-text-2">
        {label}
      </label>
      {children(id)}
      {hint ? <p className="text-[0.8125rem] text-text-3">{hint}</p> : null}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  busy,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      disabled={disabled || busy}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-[26px] w-11 shrink-0 items-center rounded-pill border border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-45",
        checked ? "bg-brand" : "bg-border-strong",
      )}
    >
      <span
        className={cn(
          "block size-5 rounded-full bg-surface-raised shadow-[var(--ada-shadow-e1)] transition-[margin] duration-150",
          checked ? "ms-[21px]" : "ms-[3px]",
        )}
      />
    </button>
  );
}

export function SegTabs<V extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: V;
  onChange: (v: V) => void;
  options: { value: V; label: ReactNode }[];
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex max-w-full gap-1 overflow-x-auto rounded-md bg-bg-sunken p-1 ada-no-scrollbar"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-8 shrink-0 whitespace-nowrap rounded-sm px-3 text-[0.875rem] font-semibold transition-colors",
            o.value === value
              ? "bg-surface text-text-1 shadow-[var(--ada-shadow-e1)]"
              : "text-text-2 hover:text-text-1",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- table */

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-lg border border-border bg-surface", className)}>
      <table className="w-full min-w-[640px] border-collapse text-[0.875rem]">{children}</table>
    </div>
  );
}
export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <th
    scope="col"
    className={cn(
      "sticky top-0 whitespace-nowrap border-b border-border bg-surface px-3 py-2 text-start text-[0.8125rem] font-semibold text-text-3",
      className,
    )}
  >
    {children}
  </th>
);
export const Td = ({
  children,
  className,
  colSpan,
}: {
  children?: ReactNode;
  className?: string;
  colSpan?: number;
}) => (
  <td
    colSpan={colSpan}
    className={cn("h-10 border-b border-border px-3 py-1.5 align-middle text-text-1", className)}
  >
    {children}
  </td>
);
export const Tr = ({
  children,
  className,
  onClick,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}) => (
  <tr onClick={onClick} className={cn("hover:bg-bg-sunken", onClick && "cursor-pointer", className)}>
    {children}
  </tr>
);

/* ---------------------------------------------------------------- states */

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-2">
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders
        <div key={i} className="h-10 animate-shimmer rounded-md bg-skeleton-base" />
      ))}
    </div>
  );
}

export function EmptyBox({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-border bg-bg-sunken/60 px-6 py-8 text-center">
      <Inbox className="size-6 text-text-3" aria-hidden />
      <p className="ada-t-label text-text-1">{title}</p>
      {hint ? <p className="max-w-sm text-[0.875rem] text-text-2">{hint}</p> : null}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: AdminApiError | Error | null; onRetry?: () => void }) {
  const L = useL();
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-2 rounded-lg border border-breaking bg-breaking-soft px-6 py-8 text-center"
    >
      <TriangleAlert className="size-6 text-breaking" aria-hidden />
      <p className="ada-t-label text-breaking">{L("Veri yüklenemedi", "Could not load data")}</p>
      {error?.message ? <p className="max-w-md text-[0.875rem] text-text-2">{error.message}</p> : null}
      {onRetry ? (
        <Btn size="sm" icon={<RefreshCw className="size-3.5" />} onClick={onRetry}>
          {L("Tekrar dene", "Retry")}
        </Btn>
      ) : null}
    </div>
  );
}

/** loading / error / empty / data in one place. */
export function Async<T>({
  q,
  isEmpty,
  empty,
  rows,
  children,
}: {
  q: { data: T | undefined; isLoading: boolean; error: AdminApiError | null; refetch: () => unknown };
  isEmpty?: (d: T) => boolean;
  empty?: ReactNode;
  rows?: number;
  children: (d: T) => ReactNode;
}) {
  if (q.isLoading) return <SkeletonRows rows={rows} />;
  if (q.error || q.data === undefined) return <ErrorBox error={q.error} onRetry={() => void q.refetch()} />;
  if (isEmpty?.(q.data)) return <>{empty}</>;
  return <>{children(q.data)}</>;
}

/* ---------------------------------------------------------------- dialogs */

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const L = useL();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--ada-z-modal)] bg-overlay" />
        <DialogPrimitive.Content
          className={cn(
            "fixed start-1/2 top-1/2 z-[var(--ada-z-modal)] flex max-h-[88dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-border bg-surface-raised shadow-[var(--ada-shadow-e4)]",
            wide ? "max-w-3xl" : "max-w-md",
          )}
        >
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <DialogPrimitive.Title className="ada-t-h3 text-text-1">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description asChild>
                  <div className="mt-1 text-[0.875rem] text-text-2">{description}</div>
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              aria-label={L("Kapat", "Close")}
              className="rounded-md p-1 text-text-3 hover:bg-bg-sunken hover:text-text-1"
            >
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer ? (
            <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>
          ) : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  tone = "danger",
  busy,
  onConfirm,
  reason,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  tone?: "danger" | "primary";
  busy?: boolean;
  onConfirm: (reason: string) => void;
  /** show a reason field; `required` blocks confirm while shorter than 3 chars */
  reason?: { required?: boolean };
}) {
  const L = useL();
  const [text, setText] = useState("");
  const blocked = !!reason?.required && text.trim().length < 3;
  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o) setText("");
        onOpenChange(o);
      }}
      title={title}
      description={body}
      footer={
        <>
          <Btn variant="ghost" onClick={() => onOpenChange(false)}>
            {L("Vazgeç", "Cancel")}
          </Btn>
          <Btn variant={tone} loading={busy} disabled={blocked} onClick={() => onConfirm(text.trim())}>
            {confirmLabel}
          </Btn>
        </>
      }
    >
      {reason ? (
        <Field label={reason.required ? L("Gerekçe (zorunlu)", "Reason (required)") : L("Gerekçe", "Reason")}>
          {(id) => (
            <Textarea
              id={id}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={300}
              rows={3}
            />
          )}
        </Field>
      ) : null}
    </Modal>
  );
}

export function Warn({ children, tone = "warn" }: { children: ReactNode; tone?: "warn" | "bad" | "info" }) {
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-2 rounded-md border px-3 py-2.5 text-[0.875rem]",
        tone === "bad" && "border-breaking bg-breaking-soft text-text-1",
        tone === "warn" && "border-warning bg-warning-soft text-text-1",
        tone === "info" && "border-info bg-info-soft text-text-1",
      )}
    >
      <TriangleAlert
        className={cn(
          "mt-0.5 size-4 shrink-0",
          tone === "bad" ? "text-breaking" : tone === "warn" ? "text-warning" : "text-info",
        )}
        aria-hidden
      />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Mono({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-xs bg-bg-sunken px-1 py-0.5 font-mono text-[0.8125rem] text-text-2">
      {children}
    </code>
  );
}
