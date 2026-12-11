import type { LucideIcon } from "lucide-react";
import "./growth.css";

export interface HowToStep {
  icon: LucideIcon;
  text: string;
}

/**
 * A tiny how-to: numbered steps, and (when motion is welcome) a calm stage that crossfades the icon of each step in turn
 * while the matching line is highlighted. Pure CSS; hidden for prefers-reduced-motion and Kolay mod, where the numbered
 * list alone carries everything.
 */
export function HowTo({
  steps,
  stepLabel,
  animLabel,
}: {
  steps: HowToStep[];
  stepLabel: (n: number) => string;
  animLabel: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div
        aria-hidden
        className="ada-howto-stage"
        style={{ "--steps": steps.length } as React.CSSProperties}
        title={animLabel}
      >
        {steps.map((s, i) => (
          <span key={s.text} data-step="" style={{ "--i": i } as React.CSSProperties}>
            <s.icon className="size-12" strokeWidth={1.5} />
          </span>
        ))}
      </div>
      <ol
        className="ada-howto-list flex flex-col gap-1.5"
        style={{ "--steps": steps.length } as React.CSSProperties}
      >
        {steps.map((s, i) => (
          <li
            key={s.text}
            data-step=""
            style={{ "--i": i } as React.CSSProperties}
            className="flex items-start gap-3 rounded-md px-2 py-1.5"
          >
            <span className="ada-t-label-sm mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-pill bg-brand-soft text-brand-soft-text tabular-nums">
              <span className="sr-only">{stepLabel(i + 1)}</span>
              <span aria-hidden>{i + 1}</span>
            </span>
            <span className="ada-t-body">{s.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
