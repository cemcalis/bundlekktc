import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "breaking";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANT: Record<ButtonVariant, string> = {
  primary:
    "bg-brand text-brand-contrast hover:bg-brand-hover border-transparent shadow-[inset_0_1px_0_color-mix(in_srgb,white_30%,transparent),0_8px_18px_-8px_color-mix(in_srgb,var(--ada-brand)_70%,transparent)]",
  secondary: "ada-glass ada-glass-thin ada-glass-flat text-text-1 hover:[--glass-bg:var(--ada-glass-thick)]",
  ghost: "bg-transparent text-text-1 border-transparent hover:bg-bg-sunken",
  danger: "bg-breaking text-on-breaking border-transparent hover:opacity-90",
  breaking: "bg-breaking-soft text-breaking border-breaking hover:opacity-90",
};
const SIZE: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3.5 text-[0.875rem]",
  md: "min-h-11 px-5 text-sm",
  lg: "min-h-12 px-6 text-base",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  block = false,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
} = {}): string {
  return cn(
    "ada-press inline-flex select-none items-center justify-center gap-2 rounded-pill border font-semibold tracking-[0.005em] whitespace-nowrap transition-colors duration-[var(--ada-dur-fast)] disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45",
    VARIANT[variant],
    SIZE[size],
    block && "w-full",
  );
}

type Common = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  icon?: ReactNode;
  iconEnd?: ReactNode;
};

export function Button({
  variant,
  size,
  block,
  icon,
  iconEnd,
  className,
  children,
  type = "button",
  loading,
  ...rest
}: Common & { loading?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={cn(buttonClasses({ variant, size, block }), className)}
      aria-busy={loading || undefined}
      disabled={rest.disabled || loading}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden
          className="size-4 animate-spin rounded-full border-2 border-current border-e-transparent"
        />
      ) : (
        icon
      )}
      {children}
      {iconEnd}
    </button>
  );
}

/** Internal (locale-aware) link styled as a button. */
export function ButtonLink({
  variant,
  size,
  block,
  icon,
  iconEnd,
  className,
  children,
  href,
  ...rest
}: Common & { href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <Link href={href} className={cn(buttonClasses({ variant, size, block }), className)} {...rest}>
      {icon}
      {children}
      {iconEnd}
    </Link>
  );
}

/** External link styled as a button (publisher CTA): plain `rel` from config, new tab. */
export function ExternalButtonLink({
  variant,
  size,
  block,
  icon,
  iconEnd,
  className,
  children,
  href,
  rel = "noopener",
  ...rest
}: Common & { href: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      href={href}
      rel={rel}
      target="_blank"
      className={cn(buttonClasses({ variant, size, block }), className)}
      {...rest}
    >
      {icon}
      {children}
      {iconEnd}
    </a>
  );
}

/** 44x44 hit area icon-only button. `label` is mandatory (aria-label). */
export function IconButton({
  label,
  children,
  className,
  tone = "plain",
  pressed,
  ...rest
}: { label: string; tone?: "plain" | "overlay" | "raised"; pressed?: boolean } & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label"
>) {
  const tones = {
    plain: "text-text-2 hover:bg-[color-mix(in_srgb,var(--ada-text-1)_7%,transparent)] hover:text-text-1",
    raised: "ada-glass ada-glass-thick text-text-1 hover:[--glass-bg:var(--ada-glass-solid-thick)]",
    overlay: "ada-glass ada-glass-image ada-glass-flat hover:opacity-90",
  } as const;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      className={cn(
        "ada-press inline-flex size-11 shrink-0 items-center justify-center rounded-pill transition-colors duration-[var(--ada-dur-fast)] disabled:opacity-45",
        tones[tone],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
