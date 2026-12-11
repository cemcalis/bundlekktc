import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * Skeleton to content crossfade. Both layers share one grid cell, so the box is the larger of the two
 * (no layout shift) and the swap is a fade + 6 px rise instead of a pop. `ready` flips on the server
 * (streamed content) or on the client (query settled). Reduced motion: tokens collapse durations to 1 ms.
 */
export function Crossfade({
  ready,
  skeleton,
  children,
  className,
}: {
  ready: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("ada-crossfade", className)} data-ready={ready}>
      <div aria-hidden className="ada-crossfade-skel">
        {skeleton}
      </div>
      <div className="ada-crossfade-body" inert={!ready || undefined}>
        {children}
      </div>
    </div>
  );
}
