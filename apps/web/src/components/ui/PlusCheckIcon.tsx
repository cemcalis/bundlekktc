/** Follow-button glyph: the plus rotates away while the check draws itself (CSS spring, `data-on`). */
export function PlusCheckIcon({ on, className }: { on: boolean; className?: string }) {
  return (
    <svg
      aria-hidden
      data-on={on}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <g className="ada-pc-plus">
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </g>
      <path className="ada-pc-check" d="M5 12.5l4.6 4.7L19 7" />
    </svg>
  );
}
