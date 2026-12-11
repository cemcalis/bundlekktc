const tryFmt = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Format a TRY amount as "₺ 1.234,56". */
export function formatTry(amount: number): string {
  return `₺ ${tryFmt.format(amount)}`;
}

/** Truncate to at most `n` words, appending an ellipsis when cut. */
export function truncateWords(s: string, n: number, ellipsis = "…"): string {
  const words = s.trim().split(/\s+/u).filter(Boolean);
  if (n <= 0) return "";
  if (words.length <= n) return words.join(" ");
  return (
    words
      .slice(0, n)
      .join(" ")
      .replace(/[\s,;:.!?-]+$/u, "") + ellipsis
  );
}
