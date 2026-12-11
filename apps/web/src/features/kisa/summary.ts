/** Kısa summaries are at most 60 words (BRIEF: 60-word story cards). */
export const KISA_WORDS = 60;

export const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/**
 * Trims text to at most `max` words, preferring to end on a sentence boundary that keeps at least half the
 * budget; otherwise cuts on a word and adds an ellipsis. Never invents text.
 */
export function clampWords(text: string, max = KISA_WORDS): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const words = clean.split(" ").filter(Boolean);
  if (words.length <= max) return clean;
  const head = words.slice(0, max).join(" ");
  // last sentence end inside the budget
  const m = [...head.matchAll(/[.!?…](?=\s|$)/g)].pop();
  if (m && m.index !== undefined && wordCount(head.slice(0, m.index + 1)) >= Math.ceil(max / 2)) {
    return head.slice(0, m.index + 1);
  }
  return `${head.replace(/[,;:\s]+$/, "")}…`;
}
