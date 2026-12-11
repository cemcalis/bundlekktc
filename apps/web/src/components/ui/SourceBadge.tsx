import type { SourceRef } from "@ada/shared";
import { cn } from "@/lib/cn";

/** Logo (or initial on brandSoft) + source name. 22 px on cards, 32 px on article pages. Never stance-colored. */
export function SourceBadge({
  source,
  size = "sm",
  showName = true,
  className,
}: {
  source: Pick<SourceRef, "name" | "shortName" | "logoUrl">;
  size?: "sm" | "lg";
  showName?: boolean;
  className?: string;
}) {
  const initial = (source.shortName || source.name).trim().charAt(0).toLocaleUpperCase("tr-TR");
  const box = size === "lg" ? "size-8 text-sm" : "size-[22px] text-[0.8125rem]";
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      {source.logoUrl ? (
        // biome-ignore lint/performance/noImgElement: tiny proxied logo
        <img
          src={source.logoUrl}
          alt=""
          width={size === "lg" ? 32 : 22}
          height={size === "lg" ? 32 : 22}
          loading="lazy"
          className={cn("shrink-0 rounded-sm bg-surface object-contain ring-1 ring-border", box)}
        />
      ) : (
        <span
          aria-hidden
          className={cn(
            "inline-flex shrink-0 items-center justify-center rounded-sm bg-brand-soft font-bold text-brand-soft-text",
            box,
          )}
        >
          {initial}
        </span>
      )}
      {showName ? (
        <span className={cn("truncate font-bold", size === "lg" ? "ada-t-label" : "ada-t-label-sm")}>
          {source.shortName || source.name}
        </span>
      ) : null}
    </span>
  );
}
