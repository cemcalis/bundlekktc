import { cn } from "@/lib/cn";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/**
 * Animated number (FX rates, temperature). Server-renderable, zero JS:
 *  - first paint: each digit rolls in from a different offset (CSS animation, springy);
 *  - later updates (revalidation / navigation keeps the DOM): the column TRANSITIONS to the new digit.
 * Digits live in clipped columns translated by `--d` (transform only). Screen readers get the plain text.
 */
export function NumberTicker({ text, className }: { text: string; className?: string }) {
  let place = 0;
  return (
    <span className={cn("ada-ticker", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="inline-flex">
        {Array.from(text).map((ch, i) => {
          const d = ch >= "0" && ch <= "9" ? Number(ch) : -1;
          // biome-ignore lint/suspicious/noArrayIndexKey: position IS the identity of a digit place
          if (d < 0) return <span key={i}>{ch}</span>;
          const p = place++;
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: position IS the identity of a digit place
            <span key={i} className="ada-digit">
              <span
                className="ada-digit-col"
                style={{ "--d": d, "--from": (d + 4 + p * 3) % 10, "--p": p } as React.CSSProperties}
              >
                {DIGITS.map((n) => (
                  <span key={n}>{n}</span>
                ))}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
