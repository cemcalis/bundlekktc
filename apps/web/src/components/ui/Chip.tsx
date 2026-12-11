import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { PlusCheckIcon } from "./PlusCheckIcon";

export type ChipVariant = "choice" | "follow" | "filter";

function chipClasses(variant: ChipVariant, selected: boolean, disabled?: boolean) {
  return cn(
    "ada-press ada-glass ada-glass-thin ada-glass-flat relative inline-flex h-11 shrink-0 items-center gap-1.5 rounded-pill border px-3.5 text-[0.875rem] font-semibold transition-colors duration-[var(--ada-dur-fast)]",
    // 44px touch target without changing the visual height
    "after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
    selected
      ? variant === "follow"
        ? "ada-select-pop border-brand bg-brand text-brand-contrast [background-image:none] shadow-[inset_0_1px_0_color-mix(in_srgb,white_28%,transparent)]"
        : "ada-select-pop border-brand bg-brand-soft text-brand-soft-text [background-image:none]"
      : "border-border-strong/70 text-text-1 hover:[--glass-bg:var(--ada-glass-thick)]",
    disabled && "pointer-events-none opacity-45",
  );
}

interface ChipProps {
  variant?: ChipVariant;
  selected?: boolean;
  disabled?: boolean;
  count?: number;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

function Inner({ variant = "choice", selected, count, icon, children }: ChipProps) {
  return (
    <>
      {variant === "follow" ? <PlusCheckIcon on={!!selected} className="size-3.5" /> : icon}
      <span>{children}</span>
      {variant === "filter" && count !== undefined ? (
        <span className="rounded-pill bg-bg-sunken px-1.5 text-[0.8125rem] tabular-nums text-text-2">
          {count}
        </span>
      ) : null}
    </>
  );
}

/** Toggle chip (button). */
export function Chip(
  props: ChipProps & { onClick?: () => void; type?: "button" | "submit"; "aria-label"?: string },
) {
  const { variant = "choice", selected = false, disabled, className, onClick, ...inner } = props;
  return (
    <button
      type="button"
      aria-pressed={variant === "filter" ? undefined : selected}
      disabled={disabled}
      onClick={onClick}
      aria-label={props["aria-label"]}
      className={cn(chipClasses(variant, selected, disabled), className)}
    >
      <Inner variant={variant} selected={selected} {...inner} />
    </button>
  );
}

/** Navigational chip (crawlable link), e.g. topic chips. */
export function ChipLink({ href, ...props }: ChipProps & { href: string }) {
  const { variant = "choice", selected = false, disabled, className } = props;
  return (
    <Link
      href={href}
      prefetch={false}
      aria-current={selected ? "page" : undefined}
      className={cn(chipClasses(variant, selected, disabled), className)}
    >
      <Inner {...props} />
    </Link>
  );
}
