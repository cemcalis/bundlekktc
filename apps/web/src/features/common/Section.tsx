import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Titled page section: one h2, optional trailing action (e.g. "Tümünü gör"). */
export function Section({
  id,
  title,
  action,
  children,
  className,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn("flex flex-col gap-4", className)}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={id} className="ada-t-h3 md:ada-t-h2">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
