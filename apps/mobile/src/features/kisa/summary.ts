/** Kısa summaries are at most 60 words (BRIEF: 60-word story cards). */
export const KISA_WORDS = 60;

export const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/**
 * Trims to at most `max` words, preferring a sentence boundary that keeps at least half the budget;
 * otherwise cuts on a word and adds an ellipsis. Never invents text.
 */
export function clampWords(text: string, max = KISA_WORDS): string {
  const clean = text.replace(/\s+/g, " ").trim();
  const words = clean.split(" ").filter(Boolean);
  if (words.length <= max) return clean;
  const head = words.slice(0, max).join(" ");
  const m = [...head.matchAll(/[.!?…](?=\s|$)/g)].pop();
  if (m && m.index !== undefined && wordCount(head.slice(0, m.index + 1)) >= Math.ceil(max / 2)) {
    return head.slice(0, m.index + 1);
  }
  return `${head.replace(/[,;:\s]+$/, "")}…`;
}

/** Next index in the deck, clamped; `dir` = +1 (swipe up) or -1 (swipe down). */
export const stepIndex = (i: number, dir: 1 | -1, total: number) => Math.max(0, Math.min(total - 1, i + dir));

/** Swipe resolution: distance or velocity decides; returns -1/0/+1 (0 = snap back). */
export function resolveSwipe(translationY: number, velocityY: number, height: number): -1 | 0 | 1 {
  const far = Math.abs(translationY) > height * 0.18;
  const fast = Math.abs(velocityY) > 700;
  if (!far && !fast) return 0;
  const dir = Math.abs(velocityY) > 700 ? velocityY : translationY;
  return dir < 0 ? 1 : -1;
}
