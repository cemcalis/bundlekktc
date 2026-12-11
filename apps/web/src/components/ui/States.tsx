"use client";

import { CircleCheck, Info, TriangleAlert, WifiOff, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { Hero3D } from "@/features/visual3d/Hero3D";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

/** Brand dome illustration in brandSoft / brand / accent (DESIGN §8). */
export function DomeIllustration({
  className,
  tone = "brand",
}: {
  className?: string;
  tone?: "brand" | "warn" | "danger";
}) {
  const dome =
    tone === "danger" ? "var(--ada-breaking)" : tone === "warn" ? "var(--ada-warning)" : "var(--ada-brand)";
  return (
    <svg viewBox="0 0 96 96" aria-hidden className={cn("size-24", className)}>
      <circle cx="48" cy="48" r="46" fill="var(--ada-brand-soft)" />
      <path d="M22 62C22 44 33 35 48 35S74 44 74 62Z" fill={dome} />
      <path
        d="M16 70c6-4 11 2 16-1s11 3 16 0 11 3 16 0 10-2 16 1"
        fill="none"
        stroke="var(--ada-brand-soft-text)"
        strokeWidth="3.5"
        strokeLinecap="round"
        opacity="0.55"
      />
      <circle cx="66" cy="26" r="6" fill="var(--ada-accent)" />
      <circle cx="66" cy="26" r="10.5" fill="none" stroke="var(--ada-accent)" strokeWidth="2" opacity="0.4" />
    </svg>
  );
}

interface StateProps {
  title?: string;
  text?: string;
  action?: ReactNode;
  className?: string;
  /** Compact (in-list) vs full page. */
  compact?: boolean;
}

function StateView({
  title,
  text,
  action,
  className,
  compact,
  tone = "brand",
  icon,
  role,
  hero,
}: StateProps & {
  tone?: "brand" | "warn" | "danger";
  icon?: ReactNode;
  role?: "status" | "alert";
  hero?: boolean;
}) {
  return (
    <div
      role={role}
      className={cn(
        "mx-auto flex max-w-md flex-col items-center text-center",
        compact ? "gap-3 py-8" : "gap-4 py-16",
        className,
      )}
    >
      <div className="relative">
        {hero ? (
          <Hero3D size="11rem" />
        ) : (
          <DomeIllustration tone={tone} className={compact ? "size-20" : "size-24"} />
        )}
        {icon ? (
          <span className="absolute -end-1 -bottom-1 inline-flex size-9 items-center justify-center rounded-pill bg-surface-raised text-text-1 shadow-e2 ring-1 ring-border">
            {icon}
          </span>
        ) : null}
      </div>
      <h2 className="font-display text-xl font-semibold tracking-[-0.005em] text-text-1">{title}</h2>
      {text ? <p className="ada-t-body-sm max-w-[34ch] text-text-2">{text}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function EmptyState(props: StateProps) {
  const t = useTranslations("Ui.empty");
  return (
    <StateView
      role="status"
      hero={!props.compact}
      {...props}
      title={props.title ?? t("title")}
      text={props.text ?? t("text")}
    />
  );
}

export function ErrorState({ onRetry, ...props }: StateProps & { onRetry?: () => void }) {
  const t = useTranslations("Ui.error");
  const a = useTranslations("action");
  return (
    <StateView
      role="alert"
      tone="danger"
      icon={<TriangleAlert aria-hidden className="size-4 text-breaking" />}
      {...props}
      title={props.title ?? t("title")}
      text={props.text ?? t("text")}
      action={props.action ?? (onRetry ? <Button onClick={onRetry}>{a("retry")}</Button> : undefined)}
    />
  );
}

/** The API is unreachable (network / 5xx): used by server pages through `settle()`. */
export function ApiDownState({ onRetry, ...props }: StateProps & { onRetry?: () => void }) {
  const t = useTranslations("Ui.apiDown");
  const a = useTranslations("action");
  return (
    <StateView
      role="alert"
      tone="warn"
      icon={<WifiOff aria-hidden className="size-4 text-warning" />}
      {...props}
      title={props.title ?? t("title")}
      text={props.text ?? t("text")}
      action={props.action ?? (onRetry ? <Button onClick={onRetry}>{a("retry")}</Button> : undefined)}
    />
  );
}

export function OfflineState(props: StateProps) {
  const t = useTranslations("Ui.offline");
  return (
    <StateView
      role="status"
      tone="warn"
      icon={<WifiOff aria-hidden className="size-4 text-warning" />}
      {...props}
      title={props.title ?? t("title")}
      text={props.text ?? t("text")}
    />
  );
}

/* ------------------------------------------------------------------ Banner */

const BANNER_TONE = {
  info: {
    box: "bg-info-soft text-text-1 border-info/30",
    icon: <Info aria-hidden className="size-4 text-info" />,
  },
  warning: {
    box: "bg-warning-soft text-text-1 border-warning/30",
    icon: <WifiOff aria-hidden className="size-4 text-warning" />,
  },
  error: {
    box: "bg-breaking-soft text-text-1 border-breaking/30",
    icon: <TriangleAlert aria-hidden className="size-4 text-breaking" />,
  },
  success: {
    box: "bg-success-soft text-text-1 border-success/30",
    icon: <CircleCheck aria-hidden className="size-4 text-success" />,
  },
} as const;

export function Banner({
  tone = "info",
  children,
  icon,
  onDismiss,
  dismissLabel,
  className,
}: {
  tone?: keyof typeof BANNER_TONE;
  children: ReactNode;
  icon?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  className?: string;
}) {
  const t = BANNER_TONE[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("ada-t-body-sm flex items-start gap-3 rounded-md border px-4 py-3", t.box, className)}
    >
      <span className="mt-0.5 shrink-0">{icon ?? t.icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="-me-2 -mt-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-pill text-text-2 hover:bg-bg-sunken"
        >
          <X aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

/** Appears while the browser is offline; cached content stays visible below it. */
export function OfflineBanner({ lastUpdated }: { lastUpdated?: string }) {
  const t = useTranslations("state");
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  if (!offline) return null;
  return <Banner tone="warning">{t("offline", { time: lastUpdated ?? "—" })}</Banner>;
}
