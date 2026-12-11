import { cn } from "@/lib/cn";

/** Loading indicator for AI summarising: satellites orbit a breathing core. Static under reduced motion. */
export function AiOrbit({ label, className }: { label: string; className?: string }) {
  return (
    <span role="status" className={cn("inline-flex items-center gap-2.5", className)}>
      <span aria-hidden className="ada-orbit">
        <span className="ada-orbit-core" />
        <span className="ada-orbit-arm" />
        <span className="ada-orbit-arm" />
        <span className="ada-orbit-arm" />
      </span>
      <span className="ada-t-label text-text-2">{label}</span>
    </span>
  );
}
