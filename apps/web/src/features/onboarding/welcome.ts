/** localStorage key set once the first-run card was dismissed or completed. */
export const WELCOME_KEY = "ada-welcomed";

/** Show the card only to a first-time visitor, and only after they had a chance to see the page (never during load). */
export function shouldShowWelcome(opts: {
  welcomed: boolean;
  scrolledPx: number;
  msSinceLoad: number;
}): boolean {
  if (opts.welcomed) return false;
  return opts.scrolledPx >= 300 || opts.msSinceLoad >= 6000;
}
